import {
  ALLOWED_IMAGE_MIME_TYPES,
  type AppConfigResponse,
  type ChatRequestBody,
  type ChatStreamEvent,
} from '../../shared/types.ts';
import { DEFAULT_LIMITS } from '../../shared/validation.ts';

export const FALLBACK_CONFIG: AppConfigResponse = {
  appName: 'IT Assist Bot',
  welcomeMessage:
    'สวัสดีครับ ผมคือ IT Assist Bot ผู้ช่วยตอบคำถามและช่วยแก้ปัญหาด้านเทคโนโลยี/ไอทีภายในองค์กร พิมพ์อาการที่พบหรือแนบรูปหน้าจอ Error ได้เลยครับ',
  privacyNotice:
    'โปรดหลีกเลี่ยงการส่งรหัสผ่าน, OTP, เลขบัตรประชาชน หรือข้อมูลความลับขององค์กรลงในแชท (ระบบนี้อยู่ในระยะทดลอง)',
  itSupportContact: 'นายเสกสรร คงมี',
  limits: {
    ...DEFAULT_LIMITS,
    allowedImageMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
  },
  categories: [
    {
      id: 'wifi',
      title: 'Wi-Fi / อินเทอร์เน็ต',
      description: 'เชื่อมต่อไม่ได้ เน็ตหลุด หรือช้าผิดปกติ',
      items: [
        {
          label: 'ขึ้น Connected, no internet',
          prompt: 'ต่อ Wi-Fi แล้วขึ้นว่า Connected, no internet ต้องแก้ไขเบื้องต้นยังไงบ้างครับ',
        },
        {
          label: 'เน็ตหลุดบ่อยบนมือถือ/โน้ตบุ๊ก',
          prompt: 'ใช้งาน Wi-Fi แล้วเน็ตหลุดบ่อยหรือช้ามาก ช่วยแนะนำวิธีเช็กและแก้เบื้องต้นทีละขั้นตอนหน่อยครับ',
        },
      ],
    },
    {
      id: 'printer',
      title: 'Printer / เครื่องพิมพ์',
      description: 'สั่งพิมพ์ไม่ออก กระดาษติด หรือหาเครื่องไม่เจอ',
      items: [
        {
          label: 'สั่งพิมพ์แล้วเอกสารค้าง',
          prompt: 'สั่งพิมพ์งานแล้วไม่ออก เอกสารค้างอยู่ในคิว ต้องเคลียร์และแก้ไขยังไงครับ',
        },
        {
          label: 'หาเครื่องพิมพ์ไม่เจอในเครื่อง',
          prompt: 'คอมพิวเตอร์มองไม่เห็นเครื่องพิมพ์ของออฟฟิศ (Offline) มีวิธีตรวจสอบเบื้องต้นยังไงบ้างครับ',
        },
      ],
    },
    {
      id: 'email',
      title: 'Email / การสื่อสาร',
      description: 'รับ-ส่งเมลไม่ได้ แนบไฟล์ไม่ผ่าน หรือพื้นที่เต็ม',
      items: [
        {
          label: 'ส่งเมลแนบไฟล์ใหญ่ไม่ได้',
          prompt: 'ต้องการส่งอีเมลพร้อมไฟล์ขนาดใหญ่แต่ส่งไม่ผ่าน มีวิธีแก้หรือทางเลือกที่ปลอดภัยแนะนำไหมครับ',
        },
        {
          label: 'ไม่ได้รับอีเมลจากลูกค้า',
          prompt: 'ไม่ได้รับอีเมลที่คนอื่นส่งมา ต้องเช็กตรงไหนบ้างครับ (เช่น Spam หรือพื้นที่เต็ม)',
        },
      ],
    },
    {
      id: 'software',
      title: 'Software / อุปกรณ์ทั่วไป',
      description: 'โปรแกรมค้าง อัปเดตไม่ได้ หรือหน้าจอขึ้น Error',
      items: [
        {
          label: 'โปรแกรมค้าง/เปิดไม่ขึ้น',
          prompt: 'โปรแกรมในคอมพิวเตอร์ค้างหรือเปิดไม่ขึ้น ควรแก้ไขเบื้องต้นอย่างไรโดยไม่ให้งานหายครับ',
        },
        {
          label: 'คอมพิวเตอร์ทำงานช้ามาก',
          prompt: 'ช่วงนี้คอมพิวเตอร์เปิดช้าและหน่วงมาก ช่วยแนะนำวิธีตรวจสอบและทำให้เร็วขึ้นสำหรับมือใหม่หน่อยครับ',
        },
      ],
    },
  ],
};

export async function fetchAppConfig(): Promise<AppConfigResponse> {
  try {
    const res = await fetch('/api/config', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return FALLBACK_CONFIG;
    const data = (await res.json()) as Partial<AppConfigResponse>;
    if (!data || typeof data.appName !== 'string') return FALLBACK_CONFIG;
    return {
      appName: data.appName,
      welcomeMessage: data.welcomeMessage ?? FALLBACK_CONFIG.welcomeMessage,
      privacyNotice: data.privacyNotice ?? FALLBACK_CONFIG.privacyNotice,
      itSupportContact: data.itSupportContact ?? '',
      limits: data.limits ?? FALLBACK_CONFIG.limits,
      categories: Array.isArray(data.categories) && data.categories.length > 0
        ? data.categories
        : FALLBACK_CONFIG.categories,
    };
  } catch {
    return FALLBACK_CONFIG;
  }
}

export interface StreamChatCallbacks {
  onDelta: (text: string) => void;
  onDone: () => void;
  onError: (message: string) => void;
}

export async function streamChat(
  body: ChatRequestBody,
  signal: AbortSignal,
  callbacks: StreamChatCallbacks
): Promise<void> {
  let response: Response;
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal.aborted) return;
    const msg =
      err instanceof Error && err.name === 'TypeError'
        ? 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'
        : 'เกิดข้อผิดพลาดระหว่างส่งคำถาม กรุณาลองใหม่อีกครั้ง';
    callbacks.onError(msg);
    return;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream')) {
    try {
      const json = (await response.json()) as { message?: string };
      callbacks.onError(
        json?.message || 'เกิดข้อผิดพลาดจากเซิร์ฟเวอร์ กรุณาลองใหม่อีกครั้ง'
      );
    } catch {
      callbacks.onError('เกิดข้อผิดพลาดจากเซิร์ฟเวอร์ กรุณาลองใหม่อีกครั้ง');
    }
    return;
  }

  if (!response.body) {
    callbacks.onError('ไม่ได้รับข้อมูลตอบกลับจากเซิร์ฟเวอร์');
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finished = false;

  const processBlock = (block: string) => {
    const dataLines = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart());
    if (dataLines.length === 0) return;

    const raw = dataLines.join('\n');
    try {
      const event = JSON.parse(raw) as ChatStreamEvent;
      if (event.type === 'delta') {
        callbacks.onDelta(event.text);
      } else if (event.type === 'done') {
        finished = true;
        callbacks.onDone();
      } else if (event.type === 'error') {
        finished = true;
        callbacks.onError(event.message);
      }
    } catch {
      // Ignore malformed SSE event chunks
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;

      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      const parts = buffer.split('\n\n');
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        processBlock(part);
      }
    }

    const tail = (buffer + decoder.decode()).replace(/\r\n/g, '\n').trim();
    if (tail) {
      processBlock(tail);
    }

    if (!finished && !signal.aborted) {
      callbacks.onDone();
    }
  } catch {
    if (!signal.aborted && !finished) {
      callbacks.onError('การเชื่อมต่อขาดหายระหว่างรับคำตอบ กรุณาลองส่งใหม่อีกครั้ง');
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore
    }
  }
}
