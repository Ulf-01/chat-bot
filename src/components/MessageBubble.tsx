import { AlertCircle, Bot, Check, Copy, RotateCcw, User } from 'lucide-react';
import { useState } from 'react';
import type { StoredMessage } from '../../shared/types.ts';
import { MarkdownContent } from './MarkdownContent.tsx';

interface MessageBubbleProps {
  message: StoredMessage;
  streaming?: boolean;
  onRetry?: () => void;
}

export function MessageBubble({ message, streaming, onRetry }: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  if (isUser) {
    return (
      <div className="flex justify-end gap-2.5 sm:gap-3">
        <div className="max-w-[88%] space-y-2 sm:max-w-[78%]">
          <div className="rounded-2xl rounded-tr-sm bg-[var(--accent-primary)] px-4 py-2.5 text-sm leading-relaxed text-white shadow-xs sm:text-[15px]">
            {message.imagePreview && (
              <a
                href={message.imagePreview}
                target="_blank"
                rel="noopener noreferrer"
                className="mb-2 block overflow-hidden rounded-xl border border-white/20"
              >
                <img
                  src={message.imagePreview}
                  alt="รูปภาพที่แนบ"
                  className="max-h-60 w-auto rounded-xl object-contain"
                />
              </a>
            )}
            {message.text ? (
              <p className="whitespace-pre-wrap break-words">{message.text}</p>
            ) : (
              <p className="italic opacity-90">แนบรูปภาพหน้าจอเพื่อวิเคราะห์</p>
            )}
          </div>
        </div>
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--accent-primary)]">
          <User className="h-4 w-4" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2.5 sm:gap-3">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] ring-1 ring-[var(--border-color)]">
        <Bot className="h-4 w-4" />
      </div>

      <div className="min-w-0 max-w-[90%] flex-1 sm:max-w-[84%]">
        <div
          className={`rounded-2xl rounded-tl-sm border px-4 py-3 shadow-xs ${
            message.error
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200'
              : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
          }`}
        >
          {message.error ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-start gap-2 text-sm">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{message.text}</span>
              </div>
              {onRetry && (
                <div>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-200 dark:hover:bg-red-900"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>ลองส่งใหม่อีกครั้ง</span>
                  </button>
                </div>
              )}
            </div>
          ) : message.text ? (
            <MarkdownContent content={message.text} streaming={streaming} />
          ) : (
            <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
              <span>กำลังคิดและเรียบเรียงคำตอบ</span>
              <span className="streaming-cursor" aria-hidden="true" />
            </div>
          )}
        </div>

        {!message.error && message.text && !streaming && (
          <div className="mt-1.5 flex items-center gap-2 px-1">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              aria-label="คัดลอกคำตอบ"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-700 dark:text-emerald-400">คัดลอกแล้ว</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>คัดลอกคำตอบ</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
