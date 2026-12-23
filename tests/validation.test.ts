import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_LIMITS,
  detectImageMimeFromBytes,
  estimateBase64Bytes,
  sanitizeMarkdownUrl,
  validateChatRequest,
} from '../shared/validation.ts';
import {
  extractSseDataLines,
  extractTextFromGeminiChunk,
  isRetriableUpstreamStatus,
  mapUpstreamError,
} from '../worker/gemini.ts';
import { isOriginAllowed, SlidingWindowRateLimiter } from '../worker/security.ts';

function toBase64(bytes: number[]): string {
  return Buffer.from(bytes).toString('base64');
}

// Valid minimal headers (12+ bytes) matching real file signatures
const VALID_PNG_B64 = toBase64([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_JPEG_B64 = toBase64([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const VALID_WEBP_B64 = toBase64([
  0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const FAKE_HTML_B64 = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');

describe('validateChatRequest', () => {
  it('accepts a valid multi-turn conversation', () => {
    const result = validateChatRequest({
      messages: [
        { role: 'user', text: 'Wi-Fi ต่อไม่ได้ครับ' },
        { role: 'model', text: 'ลองปิดแล้วเปิด Wi-Fi ใหม่ครับ' },
        { role: 'user', text: 'ลองแล้ว ยังขึ้น Connected, no internet' },
      ],
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.messages.length, 3);
      assert.equal(result.data.image, undefined);
    }
  });

  it('rejects empty messages or non-user final message', () => {
    assert.equal(validateChatRequest({ messages: [] }).ok, false);
    assert.equal(
      validateChatRequest({ messages: [{ role: 'model', text: 'สวัสดี' }] }).ok,
      false
    );
  });

  it('rejects oversized message text and history exceeding limit', () => {
    const tooLong = 'ก'.repeat(DEFAULT_LIMITS.maxMessageLength + 1);
    assert.equal(
      validateChatRequest({ messages: [{ role: 'user', text: tooLong }] }).ok,
      false
    );

    const tooMany = Array.from({ length: DEFAULT_LIMITS.maxHistoryMessages + 1 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'model',
      text: `msg ${i}`,
    }));
    assert.equal(validateChatRequest({ messages: tooMany }).ok, false);
  });

  it('accepts valid PNG/JPEG/WebP image payloads even with empty text', () => {
    for (const [mimeType, base64] of [
      ['image/png', VALID_PNG_B64],
      ['image/jpeg', VALID_JPEG_B64],
      ['image/webp', VALID_WEBP_B64],
    ] as const) {
      const result = validateChatRequest({
        messages: [{ role: 'user', text: '' }],
        image: { mimeType, base64 },
      });
      assert.equal(result.ok, true, `Expected ${mimeType} to be accepted`);
    }
  });

  it('rejects spoofed files and mismatched MIME types', () => {
    assert.equal(
      validateChatRequest({
        messages: [{ role: 'user', text: 'ดูภาพนี้ให้หน่อย' }],
        image: { mimeType: 'image/png', base64: FAKE_HTML_B64 },
      }).ok,
      false
    );

    assert.equal(
      validateChatRequest({
        messages: [{ role: 'user', text: 'ดูภาพนี้ให้หน่อย' }],
        image: { mimeType: 'image/png', base64: VALID_JPEG_B64 },
      }).ok,
      false
    );

    assert.equal(
      validateChatRequest({
        messages: [{ role: 'user', text: 'ดูภาพนี้ให้หน่อย' }],
        image: { mimeType: 'image/svg+xml', base64: FAKE_HTML_B64 },
      }).ok,
      false
    );
  });

  it('rejects images exceeding maxImageBytes', () => {
    const result = validateChatRequest(
      {
        messages: [{ role: 'user', text: 'error' }],
        image: { mimeType: 'image/png', base64: VALID_PNG_B64 },
      },
      { ...DEFAULT_LIMITS, maxImageBytes: 4 }
    );
    assert.equal(result.ok, false);
  });
});

describe('image magic byte & base64 helpers', () => {
  it('detects real file signatures and rejects unknown headers', () => {
    assert.equal(
      detectImageMimeFromBytes(new Uint8Array(Buffer.from(VALID_PNG_B64, 'base64'))),
      'image/png'
    );
    assert.equal(
      detectImageMimeFromBytes(new Uint8Array(Buffer.from(VALID_JPEG_B64, 'base64'))),
      'image/jpeg'
    );
    assert.equal(
      detectImageMimeFromBytes(new Uint8Array(Buffer.from(VALID_WEBP_B64, 'base64'))),
      'image/webp'
    );
    assert.equal(
      detectImageMimeFromBytes(new Uint8Array(Buffer.from('not-an-image-file'))),
      null
    );
  });

  it('estimates base64 decoded bytes accurately', () => {
    const sample = Buffer.from('hello world!').toString('base64');
    assert.equal(estimateBase64Bytes(sample), 12);
  });
});

describe('sanitizeMarkdownUrl', () => {
  it('allows safe protocols and rejects XSS vectors', () => {
    assert.equal(sanitizeMarkdownUrl('https://example.com/help'), 'https://example.com/help');
    assert.equal(sanitizeMarkdownUrl('http://example.com'), 'http://example.com/');
    assert.equal(sanitizeMarkdownUrl('mailto:it@example.com'), 'mailto:it@example.com');
    assert.equal(sanitizeMarkdownUrl('#step-1'), '#step-1');
    assert.equal(sanitizeMarkdownUrl('javascript:alert(1)'), '');
    assert.equal(sanitizeMarkdownUrl('data:text/html,<script>alert(1)</script>'), '');
    assert.equal(sanitizeMarkdownUrl('vbscript:msgbox(1)'), '');
  });
});

describe('security controls', () => {
  it('enforces same-origin and ALLOWED_ORIGINS allowlist', () => {
    assert.equal(isOriginAllowed(undefined, 'https://bot.pages.dev/api/chat', []), true);
    assert.equal(
      isOriginAllowed('https://bot.pages.dev', 'https://bot.pages.dev/api/chat', []),
      true
    );
    assert.equal(
      isOriginAllowed('https://evil.example', 'https://bot.pages.dev/api/chat', []),
      false
    );
    assert.equal(
      isOriginAllowed('https://intranet.corp', 'https://bot.pages.dev/api/chat', [
        'https://intranet.corp',
      ]),
      true
    );
  });

  it('rate limits requests inside the sliding window and recovers afterward', () => {
    const limiter = new SlidingWindowRateLimiter(1000, 100);
    assert.equal(limiter.check('1.2.3.4', 2, 100).allowed, true);
    assert.equal(limiter.check('1.2.3.4', 2, 200).allowed, true);
    const blocked = limiter.check('1.2.3.4', 2, 300);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);
    assert.equal(limiter.check('1.2.3.4', 2, 1200).allowed, true);
  });
});

describe('SSE parser and Gemini error mapping', () => {
  it('buffers partial SSE chunks across boundaries', () => {
    const first = extractSseDataLines('data: {"candidates":[{"content":{"parts":[{"text":"สวัสดี"}]}}]}\n\ndata: {"part');
    assert.equal(first.events.length, 1);
    assert.equal(first.remainder, 'data: {"part');

    const second = extractSseDataLines(
      `${first.remainder}ial":true}\n\n`
    );
    assert.equal(second.events.length, 1);
    assert.equal(second.events[0], '{"partial":true}');
  });

  it('extracts text, skips internal thought parts, and handles blocked prompt feedback', () => {
    const ok = extractTextFromGeminiChunk(
      '{"candidates":[{"content":{"parts":[{"text":"internal reasoning","thought":true},{"text":"ขั้นตอนที่ 1"}]}}]}'
    );
    assert.deepEqual(ok, { text: 'ขั้นตอนที่ 1', blocked: false });

    const blocked = extractTextFromGeminiChunk(
      '{"promptFeedback":{"blockReason":"SAFETY"}}'
    );
    assert.deepEqual(blocked, { text: '', blocked: true });
  });

  it('maps upstream HTTP statuses with safe status hints and without leaking secrets', () => {
    assert.equal(mapUpstreamError(429).code, 'RATE_LIMIT');
    assert.equal(mapUpstreamError(400).code, 'INVALID_INPUT');
    assert.equal(mapUpstreamError(403).code, 'CONFIG_ERROR');
    assert.equal(mapUpstreamError(503).code, 'UPSTREAM_ERROR');
    assert.match(mapUpstreamError(503).message, /503/);
    assert.equal(mapUpstreamError(500).code, 'UPSTREAM_ERROR');
    assert.equal(isRetriableUpstreamStatus(503), true);
    assert.equal(isRetriableUpstreamStatus(429), true);
    assert.equal(isRetriableUpstreamStatus(400), false);
    assert.equal(isRetriableUpstreamStatus(403), false);
  });
});
