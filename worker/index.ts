import { Hono } from 'hono';
import { validateChatRequest } from '../shared/validation.ts';
import {
  buildPublicConfig,
  buildSystemInstruction,
  getRuntimeConfig,
  type Env,
} from './config.ts';
import { createGeminiSseResponse } from './gemini.ts';
import {
  applySecurityHeaders,
  getClientIp,
  isOriginAllowed,
  readJsonWithLimit,
  SlidingWindowRateLimiter,
} from './security.ts';

const app = new Hono<{ Bindings: Env }>();
const rateLimiter = new SlidingWindowRateLimiter(60_000, 5_000);

// Apply strict security headers to all API responses.
app.use('/api/*', async (c, next) => {
  await next();
  applySecurityHeaders(c.res.headers);
});

app.get('/api/health', (c) => {
  return c.json({ status: 'ok' });
});

app.get('/api/config', (c) => {
  const config = getRuntimeConfig(c.env);
  return c.json(buildPublicConfig(config));
});

app.options('/api/chat', (c) => {
  const config = getRuntimeConfig(c.env);
  const origin = c.req.header('origin');
  if (!isOriginAllowed(origin, c.req.url, config.allowedOrigins)) {
    return c.json({ code: 'ORIGIN_DENIED', message: 'ไม่ได้รับอนุญาตให้เรียกใช้งานจากแหล่งที่มานี้' }, 403);
  }
  const headers = new Headers();
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }
  headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  headers.set('Access-Control-Max-Age', '600');
  applySecurityHeaders(headers);
  return new Response(null, { status: 204, headers });
});

app.post('/api/chat', async (c) => {
  const config = getRuntimeConfig(c.env);
  const origin = c.req.header('origin');

  if (!isOriginAllowed(origin, c.req.url, config.allowedOrigins)) {
    return c.json(
      { code: 'ORIGIN_DENIED', message: 'ไม่ได้รับอนุญาตให้เรียกใช้งานจากโดเมนนี้' },
      403
    );
  }

  const clientIp = getClientIp(c);
  const rateDecision = rateLimiter.check(clientIp, config.rateLimitPerMin);
  if (!rateDecision.allowed) {
    c.header('Retry-After', String(rateDecision.retryAfterSeconds));
    return c.json(
      {
        code: 'RATE_LIMIT',
        message: `ส่งคำถามถี่เกินกำหนด กรุณารอประมาณ ${rateDecision.retryAfterSeconds} วินาทีแล้วลองใหม่อีกครั้ง`,
      },
      429
    );
  }

  const apiKey = (c.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    return c.json(
      {
        code: 'CONFIG_ERROR',
        message: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์ กรุณาติดต่อผู้ดูแลระบบ',
      },
      503
    );
  }

  // Bound raw JSON payload strictly (base64 overhead is ~4/3 plus text/JSON wrapper).
  const maxBodyBytes = Math.ceil(config.limits.maxImageBytes * 1.45) + 128 * 1024;
  const bodyResult = await readJsonWithLimit(c.req.raw, maxBodyBytes);
  if (!bodyResult.ok) {
    return c.json({ code: 'INVALID_INPUT', message: bodyResult.error }, bodyResult.status);
  }

  const validation = validateChatRequest(bodyResult.data, config.limits);
  if (!validation.ok) {
    return c.json({ code: 'INVALID_INPUT', message: validation.error }, 400);
  }

  // Abort upstream request if client cancels or timeout hits (45s).
  // Cleanup runs after the SSE stream finishes, fails, or is cancelled.
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 45_000);
  const onClientAbort = () => controller.abort();
  c.req.raw.signal.addEventListener('abort', onClientAbort, { once: true });

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearTimeout(timeoutId);
    c.req.raw.signal.removeEventListener('abort', onClientAbort);
  };

  try {
    const response = await createGeminiSseResponse({
      apiKey,
      model: config.model,
      fallbackModels: config.fallbackModels,
      chat: validation.data,
      systemInstruction: buildSystemInstruction(config),
      signal: controller.signal,
      onCleanup: cleanup,
    });

    if (origin) {
      response.headers.set('Access-Control-Allow-Origin', origin);
      response.headers.set('Vary', 'Origin');
    }
    response.headers.set('X-RateLimit-Remaining', String(rateDecision.remaining));
    applySecurityHeaders(response.headers);
    return response;
  } catch (err) {
    cleanup();
    throw err;
  }
});

// Reject any unknown API route cleanly.
app.all('/api/*', (c) => {
  return c.json({ code: 'NOT_FOUND', message: 'ไม่พบ API ที่ร้องขอ' }, 404);
});

// Fallback to Cloudflare Static Assets (SPA routing handled by wrangler.jsonc).
app.all('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
