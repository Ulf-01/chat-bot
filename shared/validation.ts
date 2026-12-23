import {
  ALLOWED_IMAGE_MIME_TYPES,
  type AllowedImageMimeType,
  type ApiMessage,
  type ChatRequestBody,
} from './types.ts';

export interface ValidationLimits {
  maxMessageLength: number;
  maxHistoryMessages: number;
  maxImageBytes: number;
}

export const DEFAULT_LIMITS: ValidationLimits = {
  maxMessageLength: 4000,
  maxHistoryMessages: 12,
  maxImageBytes: 4 * 1024 * 1024, // 4 MB
};

export function isAllowedImageMimeType(value: unknown): value is AllowedImageMimeType {
  return (
    typeof value === 'string' &&
    (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(value)
  );
}

const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * Strips any optional whitespace and validates base64 characters without allocating a huge buffer.
 */
export function normalizeBase64(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, '');
  if (cleaned.length === 0 || cleaned.length % 4 !== 0) {
    return null;
  }
  if (!BASE64_PATTERN.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function estimateBase64Bytes(base64: string): number {
  const len = base64.length;
  if (len === 0) return 0;
  let padding = 0;
  if (base64.endsWith('==')) padding = 2;
  else if (base64.endsWith('=')) padding = 1;
  return Math.floor((len * 3) / 4) - padding;
}

function decodeBase64Prefix(base64: string, maxChars = 24): Uint8Array | null {
  try {
    const slice = base64.slice(0, Math.min(base64.length, maxChars));
    const alignedLen = slice.length - (slice.length % 4);
    if (alignedLen < 4) return null;
    const binary = atob(slice.slice(0, alignedLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Inspects file signature (magic bytes) so renamed non-image files cannot bypass MIME checks.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): AllowedImageMimeType | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // WebP: "RIFF" ???? "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function validateChatRequest(
  payload: unknown,
  limits: ValidationLimits = DEFAULT_LIMITS
): ValidationResult<ChatRequestBody> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'รูปแบบคำขอไม่ถูกต้อง' };
  }

  const record = payload as Record<string, unknown>;
  const rawMessages = record.messages;

  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    return { ok: false, error: 'กรุณาพิมพ์ข้อความก่อนส่ง' };
  }

  if (rawMessages.length > limits.maxHistoryMessages) {
    return {
      ok: false,
      error: `ส่งประวัติการสนทนาได้สูงสุด ${limits.maxHistoryMessages} ข้อความต่อรอบ กรุณาเริ่มแชทใหม่`,
    };
  }

  const messages: ApiMessage[] = [];
  for (let i = 0; i < rawMessages.length; i += 1) {
    const item = rawMessages[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'รูปแบบข้อความในประวัติแชทไม่ถูกต้อง' };
    }
    const msg = item as Record<string, unknown>;
    if (msg.role !== 'user' && msg.role !== 'model') {
      return { ok: false, error: 'บทบาทของข้อความไม่ถูกต้อง' };
    }
    if (typeof msg.text !== 'string') {
      return { ok: false, error: 'ข้อความต้องเป็นตัวอักษร' };
    }

    const text = msg.text.trim();
    if (text.length > limits.maxMessageLength) {
      return {
        ok: false,
        error: `ข้อความยาวเกินกำหนด (สูงสุด ${limits.maxMessageLength.toLocaleString()} ตัวอักษร)`,
      };
    }

    // Allow empty text only on the final user message when an image is attached.
    const isFinalMessage = i === rawMessages.length - 1;
    if (text.length === 0 && !(isFinalMessage && msg.role === 'user' && record.image)) {
      return { ok: false, error: 'พบข้อความว่างในคำขอ' };
    }

    messages.push({ role: msg.role, text });
  }

  const lastMessage = messages[messages.length - 1];
  if (lastMessage.role !== 'user') {
    return { ok: false, error: 'ข้อความล่าสุดต้องมาจากผู้ใช้งาน' };
  }

  let validatedImage: ChatRequestBody['image'] | undefined;
  if (record.image !== undefined && record.image !== null) {
    if (typeof record.image !== 'object' || Array.isArray(record.image)) {
      return { ok: false, error: 'รูปแบบข้อมูลรูปภาพไม่ถูกต้อง' };
    }
    const img = record.image as Record<string, unknown>;
    if (!isAllowedImageMimeType(img.mimeType)) {
      return {
        ok: false,
        error: 'รองรับเฉพาะไฟล์รูปภาพ PNG, JPEG และ WebP เท่านั้น',
      };
    }
    if (typeof img.base64 !== 'string') {
      return { ok: false, error: 'ข้อมูลรูปภาพไม่ถูกต้อง' };
    }

    const normalized = normalizeBase64(img.base64);
    if (!normalized) {
      return { ok: false, error: 'ข้อมูลรูปภาพไม่สมบูรณ์' };
    }

    const decodedBytes = estimateBase64Bytes(normalized);
    if (decodedBytes <= 0 || decodedBytes > limits.maxImageBytes) {
      const maxMb = (limits.maxImageBytes / (1024 * 1024)).toFixed(0);
      return { ok: false, error: `ขนาดรูปภาพต้องไม่เกิน ${maxMb} MB` };
    }

    const headerBytes = decodeBase64Prefix(normalized);
    const detectedMime = headerBytes ? detectImageMimeFromBytes(headerBytes) : null;
    if (!detectedMime || detectedMime !== img.mimeType) {
      return {
        ok: false,
        error: 'ไฟล์ที่แนบไม่ตรงกับชนิดรูปภาพที่ระบุ (อนุญาตเฉพาะ PNG, JPEG, WebP จริง)',
      };
    }

    validatedImage = {
      mimeType: img.mimeType,
      base64: normalized,
    };
  }

  return {
    ok: true,
    data: {
      messages,
      ...(validatedImage ? { image: validatedImage } : {}),
    },
  };
}

/**
 * Restricts Markdown links to safe protocols only to guard against javascript:/data: XSS.
 */
export function sanitizeMarkdownUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:'
    ) {
      return parsed.href;
    }
    return '';
  } catch {
    // Reject ambiguous relative/scheme-less URLs except simple anchors
    return '';
  }
}

export function sanitizePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}
