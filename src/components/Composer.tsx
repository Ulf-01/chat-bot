import { ImagePlus, SendHorizontal, Square, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react';
import { prepareImageFile, type PreparedImage } from '../lib/image.ts';

interface ComposerProps {
  maxMessageLength: number;
  maxImageBytes: number;
  isStreaming: boolean;
  onSend: (text: string, image?: PreparedImage) => void;
  onStop: () => void;
}

export function Composer({
  maxMessageLength,
  maxImageBytes,
  isStreaming,
  onSend,
  onStop,
}: ComposerProps) {
  const [text, setText] = useState('');
  const [image, setImage] = useState<PreparedImage | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [processingImage, setProcessingImage] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const handleFile = async (file: File) => {
    setImageError(null);
    setProcessingImage(true);
    try {
      const prepared = await prepareImageFile(file, maxImageBytes);
      setImage(prepared);
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : 'ไม่สามารถแนบรูปภาพนี้ได้'
      );
    } finally {
      setProcessingImage(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await handleFile(file);
  };

  const handlePaste = async (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await handleFile(file);
          return;
        }
      }
    }
  };

  const submit = () => {
    if (isStreaming || processingImage) return;
    const trimmed = text.trim();
    if (!trimmed && !image) return;
    if (trimmed.length > maxMessageLength) return;
    onSend(trimmed, image ?? undefined);
    setText('');
    setImage(null);
    setImageError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const maxMb = (maxImageBytes / (1024 * 1024)).toFixed(0);
  const canSend =
    !isStreaming &&
    !processingImage &&
    (text.trim().length > 0 || Boolean(image)) &&
    text.trim().length <= maxMessageLength;

  return (
    <div className="border-t border-[var(--border-color)] bg-[var(--bg-surface)] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-4">
      <div className="mx-auto max-w-3xl">
        {image && (
          <div className="mb-2 flex items-center gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-2">
            <img
              src={image.previewUrl}
              alt="ตัวอย่างรูปภาพที่แนบ"
              className="h-14 w-14 rounded-lg object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                {image.originalName}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {(image.sizeBytes / 1024).toFixed(0)} KB · ล้างข้อมูล EXIF อัตโนมัติแล้ว
              </p>
            </div>
            <button
              type="button"
              onClick={() => setImage(null)}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-red-600"
              aria-label="ลบรูปภาพที่แนบ"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {imageError && (
          <div className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
            {imageError}
          </div>
        )}

        <div className="flex items-end gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-app)] p-2 transition focus-within:border-[var(--accent-primary)] focus-within:ring-2 focus-within:ring-[var(--accent-primary)]/15">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleFileChange}
          />
          <button
            type="button"
            disabled={isStreaming || processingImage}
            onClick={() => fileInputRef.current?.click()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            title={`แนบรูปภาพหน้าจอ Error (PNG, JPEG, WebP สูงสุด ${maxMb} MB)`}
            aria-label="แนบรูปภาพหน้าจอ Error"
          >
            <ImagePlus className="h-5 w-5" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            maxLength={maxMessageLength + 100}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={
              processingImage
                ? 'กำลังเตรียมรูปภาพ...'
                : 'พิมพ์ปัญหาที่พบ หรือวาง/แนบรูปภาพหน้าจอ Error...'
            }
            className="chat-scroll max-h-40 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/80 focus:outline-none sm:text-[15px]"
            aria-label="พิมพ์คำถาม"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white transition hover:bg-red-700"
              title="หยุดการตอบ"
              aria-label="หยุดการตอบ"
            >
              <Square className="h-4 w-4 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              disabled={!canSend}
              onClick={submit}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
              title="ส่งคำถาม"
              aria-label="ส่งคำถาม"
            >
              <SendHorizontal className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-[var(--text-secondary)]">
          <span>
            Enter ส่ง · Shift+Enter ขึ้นบรรทัดใหม่ · รองรับ PNG/JPEG/WebP ไม่เกิน {maxMb} MB
          </span>
          {text.length > maxMessageLength * 0.75 && (
            <span
              className={
                text.length > maxMessageLength ? 'font-semibold text-red-600' : ''
              }
            >
              {text.length.toLocaleString()}/{maxMessageLength.toLocaleString()}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
