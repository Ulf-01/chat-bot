import type { Context } from 'hono';

export const API_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=()',
  'Cache-Control': 'no-store',
};

export function applySecurityHeaders(headers: Headers): void {
  for (const [key, value] of Object.entries(API_SECURITY_HEADERS)) {
    headers.set(key, value);
  }
}

export function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isOriginAllowed(
  requestOriginHeader: string | undefined,
  requestUrl: string,
  allowedOrigins: string[]
): boolean {
  // Requests without an Origin header are typically same-origin non-CORS or server checks.
  if (!requestOriginHeader) {
    return true;
  }

  const origin = normalizeOrigin(requestOriginHeader);
  if (!origin) {
    return false;
  }

  const selfOrigin = normalizeOrigin(requestUrl);
  if (selfOrigin && origin === selfOrigin) {
    return true;
  }

  return allowedOrigins.includes(origin);
}

export function getClientIp(c: Context): string {
  const cfIp = c.req.header('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;

  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  return 'local-client';
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

/**
 * Lightweight in-memory sliding-window rate limiter per Worker isolate.
 * Pair with Cloudflare WAF Rate Limiting rules for global enforcement across PoPs.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private lastCleanup = 0;

  constructor(windowMs = 60_000, maxKeys = 5_000) {
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
  }

  check(key: string, limit: number, now = Date.now()): RateLimitDecision {
    if (now - this.lastCleanup > this.windowMs || this.buckets.size > this.maxKeys) {
      this.cleanup(now);
    }

    const windowStart = now - this.windowMs;
    const existing = this.buckets.get(key) ?? [];
    const active = existing.filter((ts) => ts > windowStart);

    if (active.length >= limit) {
      const oldest = active[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(key, active);
      return { allowed: false, retryAfterSeconds, remaining: 0 };
    }

    active.push(now);
    this.buckets.set(key, active);
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, limit - active.length),
    };
  }

  private cleanup(now: number): void {
    const windowStart = now - this.windowMs;
    for (const [key, timestamps] of this.buckets.entries()) {
      const active = timestamps.filter((ts) => ts > windowStart);
      if (active.length === 0) {
        this.buckets.delete(key);
      } else {
        this.buckets.set(key, active);
      }
    }
    this.lastCleanup = now;
  }
}

export type JsonReadResult =
  | { ok: true; data: unknown }
  | { ok: false; status: 400 | 413; error: string };

/**
 * Reads a JSON request body while strictly enforcing a maximum decoded byte count
 * (protects against spoofed or missing Content-Length headers).
 */
export async function readJsonWithLimit(
  request: Request,
  maxBytes: number
): Promise<JsonReadResult> {
  const declaredLength = request.headers.get('content-length');
  if (declaredLength) {
    const parsedLength = Number.parseInt(declaredLength, 10);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return { ok: false, status: 413, error: 'ขนาดข้อมูลที่ส่งมาใหญ่เกินกำหนด' };
    }
  }

  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return { ok: false, status: 400, error: 'รูปแบบ Content-Type ต้องเป็น application/json' };
  }

  const body = request.body;
  if (!body) {
    return { ok: false, status: 400, error: 'ไม่พบข้อมูลคำขอ' };
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, error: 'ขนาดข้อมูลที่ส่งมาใหญ่เกินกำหนด' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: 'ไม่สามารถอ่านข้อมูลคำขอได้' };
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(merged);
    const data = JSON.parse(text) as unknown;
    return { ok: true, data };
  } catch {
    return { ok: false, status: 400, error: 'รูปแบบ JSON ไม่ถูกต้อง' };
  }
}
