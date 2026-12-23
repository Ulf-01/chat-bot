import type { ChatRequestBody, ChatStreamEvent } from '../shared/types.ts';

interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

interface GeminiChunkPayload {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
      }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
}

export function buildGeminiRequestBody(
  chat: ChatRequestBody,
  systemInstruction: string
): Record<string, unknown> {
  const contents: GeminiContent[] = chat.messages.map((msg, index) => {
    const isLast = index === chat.messages.length - 1;
    const parts: GeminiPart[] = [];

    if (msg.text.length > 0) {
      parts.push({ text: msg.text });
    } else if (isLast && chat.image) {
      parts.push({
        text: 'กรุณาช่วยวิเคราะห์รูปภาพหน้าจอนี้ อธิบายสาเหตุที่น่าจะเกิดขึ้น และแนะนำวิธีแก้ปัญหาทีละขั้นตอน',
      });
    }

    if (isLast && chat.image && msg.role === 'user') {
      parts.push({
        inlineData: {
          mimeType: chat.image.mimeType,
          data: chat.image.base64,
        },
      });
    }

    return { role: msg.role, parts };
  });

  return {
    systemInstruction: {
      parts: [{ text: systemInstruction }],
    },
    contents,
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 4096,
    },
  };
}

/**
 * Extracts completed SSE `data:` payloads from a buffered string, keeping any incomplete tail.
 */
export function extractSseDataLines(buffer: string): {
  events: string[];
  remainder: string;
} {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const remainder = blocks.pop() ?? '';
  const events: string[] = [];

  for (const block of blocks) {
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length > 0) {
      events.push(dataLines.join('\n'));
    }
  }

  return { events, remainder };
}

export function extractTextFromGeminiChunk(rawJson: string): {
  text: string;
  blocked: boolean;
} {
  try {
    const parsed = JSON.parse(rawJson) as GeminiChunkPayload;
    if (parsed.promptFeedback?.blockReason) {
      return { text: '', blocked: true };
    }
    const candidate = parsed.candidates?.[0];
    const parts = candidate?.content?.parts ?? [];
    let text = '';
    for (const part of parts) {
      // Skip internal model reasoning parts so users only receive the final answer.
      if (part.thought === true) continue;
      if (typeof part.text === 'string') {
        text += part.text;
      }
    }
    return { text, blocked: false };
  } catch {
    return { text: '', blocked: false };
  }
}

export function mapUpstreamError(status: number): {
  code: 'RATE_LIMIT' | 'INVALID_INPUT' | 'CONFIG_ERROR' | 'UPSTREAM_ERROR';
  message: string;
} {
  if (status === 429) {
    return {
      code: 'RATE_LIMIT',
      message: 'ขณะนี้มีผู้ใช้งานเกินโควตาของระบบ AI กรุณารอสักครู่แล้วลองส่งใหม่อีกครั้ง (429)',
    };
  }
  if (status === 400) {
    return {
      code: 'INVALID_INPUT',
      message: 'ระบบ AI ไม่สามารถประมวลผลคำขอนี้ได้ กรุณาตรวจสอบข้อความหรือรูปภาพแล้วลองใหม่ (400)',
    };
  }
  if (status === 401 || status === 403 || status === 404) {
    return {
      code: 'CONFIG_ERROR',
      message: `การตั้งค่าบริการ AI ยังไม่พร้อมใช้งาน กรุณาติดต่อผู้ดูแลระบบ (${status})`,
    };
  }
  if (status === 503) {
    return {
      code: 'UPSTREAM_ERROR',
      message: 'ขณะนี้เซิร์ฟเวอร์ AI มีผู้ใช้งานหนาแน่นชั่วคราว กรุณารอสักครู่แล้วกดลองส่งใหม่อีกครั้ง (503)',
    };
  }
  return {
    code: 'UPSTREAM_ERROR',
    message: `บริการ AI ขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้งในภายหลัง (${status})`,
  };
}

export function isRetriableUpstreamStatus(status: number): boolean {
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 404
  );
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function formatSseEvent(event: ChatStreamEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export interface StreamGeminiOptions {
  apiKey: string;
  model: string;
  fallbackModels?: string[];
  chat: ChatRequestBody;
  systemInstruction: string;
  signal: AbortSignal;
  onCleanup?: () => void;
}

export async function createGeminiSseResponse(
  options: StreamGeminiOptions
): Promise<Response> {
  const modelsToTry = [
    options.model,
    ...(options.fallbackModels ?? []),
  ].filter((m, idx, arr) => m.length > 0 && arr.indexOf(m) === idx);

  const requestBodyJson = JSON.stringify(
    buildGeminiRequestBody(options.chat, options.systemInstruction)
  );

  let upstreamResponse: Response | null = null;
  let lastStatus = 0;

  for (let i = 0; i < modelsToTry.length; i += 1) {
    const modelName = modelsToTry[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName
    )}:streamGenerateContent?alt=sse`;

    // Retry transient overload on the primary model once before moving to fallback models.
    const maxAttempts = i === 0 ? 2 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': options.apiKey,
          },
          body: requestBodyJson,
          signal: options.signal,
        });

        if (res.ok && res.body) {
          upstreamResponse = res;
          break;
        }

        lastStatus = res.status;
        // Release unread error body to avoid lingering connections on Workers.
        await res.body?.cancel().catch(() => {});

        if (!isRetriableUpstreamStatus(res.status)) {
          options.onCleanup?.();
          const mapped = mapUpstreamError(res.status);
          return new Response(
            formatSseEvent({ type: 'error', code: mapped.code, message: mapped.message }),
            {
              status: res.status === 429 ? 429 : 502,
              headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
            }
          );
        }

        // Wait briefly before retrying the same model on 503/500/504 (skip wait on 404/429).
        if (attempt + 1 < maxAttempts && (res.status === 503 || res.status === 500 || res.status === 504)) {
          await sleepWithAbort(450, options.signal);
        } else if (res.status === 404) {
          // Immediately jump to next fallback model if current model ID is unavailable.
          break;
        }
      } catch (err) {
        if (options.signal.aborted) {
          options.onCleanup?.();
          return new Response(null, { status: 499 });
        }
        const isLastTry = i === modelsToTry.length - 1 && attempt + 1 === maxAttempts;
        if (isLastTry) {
          options.onCleanup?.();
          const isAbort = err instanceof Error && err.name === 'AbortError';
          const message = isAbort
            ? 'หมดเวลาการรอคำตอบจากระบบ AI กรุณาลองส่งใหม่อีกครั้ง'
            : 'ไม่สามารถเชื่อมต่อบริการ AI ได้ชั่วคราว กรุณาลองใหม่อีกครั้ง';
          return new Response(
            formatSseEvent({ type: 'error', code: 'UPSTREAM_ERROR', message }),
            {
              status: 502,
              headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
            }
          );
        }
      }
    }

    if (upstreamResponse) break;
  }

  if (!upstreamResponse || !upstreamResponse.body) {
    options.onCleanup?.();
    const mapped = mapUpstreamError(lastStatus || 503);
    return new Response(
      formatSseEvent({ type: 'error', code: mapped.code, message: mapped.message }),
      {
        status: lastStatus === 429 ? 429 : 502,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      }
    );
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8');
  const upstreamReader = upstreamResponse.body.getReader();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = '';
      let emittedText = false;
      let sawBlocked = false;

      const emit = (event: ChatStreamEvent) => {
        controller.enqueue(encoder.encode(formatSseEvent(event)));
      };

      try {
        while (true) {
          const { value, done } = await upstreamReader.read();
          if (done) break;
          if (!value) continue;

          buffer += decoder.decode(value, { stream: true });
          const { events, remainder } = extractSseDataLines(buffer);
          buffer = remainder;

          for (const dataStr of events) {
            if (dataStr === '[DONE]') continue;
            const { text, blocked } = extractTextFromGeminiChunk(dataStr);
            if (blocked) sawBlocked = true;
            if (text) {
              emittedText = true;
              emit({ type: 'delta', text });
            }
          }
        }

        // Flush any trailing chunk after EOF.
        const finalText = buffer + decoder.decode();
        if (finalText.trim().length > 0) {
          const { events } = extractSseDataLines(`${finalText}\n\n`);
          for (const dataStr of events) {
            if (dataStr === '[DONE]') continue;
            const { text, blocked } = extractTextFromGeminiChunk(dataStr);
            if (blocked) sawBlocked = true;
            if (text) {
              emittedText = true;
              emit({ type: 'delta', text });
            }
          }
        }

        if (!emittedText && sawBlocked) {
          emit({
            type: 'error',
            code: 'INVALID_INPUT',
            message: 'ระบบไม่สามารถตอบคำถามนี้ได้ตามนโยบายความปลอดภัย กรุณาปรับคำถามใหม่อีกครั้ง',
          });
        } else if (!emittedText) {
          emit({
            type: 'error',
            code: 'UPSTREAM_ERROR',
            message: 'ไม่ได้รับคำตอบจากระบบ AI กรุณาลองใหม่อีกครั้ง',
          });
        } else {
          emit({ type: 'done' });
        }
      } catch {
        if (!options.signal.aborted) {
          emit({
            type: 'error',
            code: 'UPSTREAM_ERROR',
            message: 'การเชื่อมต่อสตรีมขาดหาย กรุณาลองส่งคำถามอีกครั้ง',
          });
        }
      } finally {
        options.onCleanup?.();
        try {
          upstreamReader.releaseLock();
        } catch {
          // Ignore lock release failures
        }
        controller.close();
      }
    },
    cancel() {
      options.onCleanup?.();
      void upstreamReader.cancel();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive',
    },
  });
}
