import { Menu, Moon, Plus, ShieldAlert, Sun } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ApiMessage,
  AppConfigResponse,
  StoredMessage,
} from '../shared/types.ts';
import { Composer } from './components/Composer.tsx';
import { MessageBubble } from './components/MessageBubble.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { SuggestedPrompts } from './components/SuggestedPrompts.tsx';
import { useChatStorage } from './hooks/useChatStorage.ts';
import { useTheme } from './hooks/useTheme.ts';
import { FALLBACK_CONFIG, fetchAppConfig, streamChat } from './lib/api.ts';
import type { PreparedImage } from './lib/image.ts';

function makeMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Builds a bounded history array ending with the latest user message,
 * ensuring the first entry has role `user` for Gemini API compatibility.
 */
function buildApiMessages(
  existing: StoredMessage[],
  latestUserText: string,
  maxHistoryMessages: number
): ApiMessage[] {
  const usable: ApiMessage[] = existing
    .filter((m) => !m.error && m.text.trim().length > 0)
    .map((m) => ({ role: m.role, text: m.text.trim() }));

  const keepPrevious = Math.max(0, maxHistoryMessages - 1);
  const sliced = usable.slice(-keepPrevious);

  while (sliced.length > 0 && sliced[0].role !== 'user') {
    sliced.shift();
  }

  sliced.push({ role: 'user', text: latestUserText });
  return sliced;
}

export default function App() {
  const [config, setConfig] = useState<AppConfigResponse>(FALLBACK_CONFIG);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const { theme, toggleTheme } = useTheme();
  const {
    sessions,
    activeSession,
    activeSessionId,
    startNewChat,
    selectSession,
    deleteSession,
    clearAllSessions,
    ensureSessionWithMessages,
    updateAssistantMessage,
  } = useChatStorage();

  useEffect(() => {
    let mounted = true;
    void fetchAppConfig().then((cfg) => {
      if (!mounted) return;
      setConfig(cfg);
      document.title = cfg.appName;
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeSession?.messages.length, isStreaming]);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setStreamingMsgId(null);
  }, []);

  const handleSend = useCallback(
    async (rawText: string, image?: PreparedImage) => {
      if (isStreaming) return;
      const text = rawText.trim();
      if (!text && !image) return;

      const userMsg: StoredMessage = {
        id: makeMessageId(),
        role: 'user',
        text,
        createdAt: Date.now(),
        ...(image
          ? {
              imagePreview: image.thumbnailUrl,
              imageMimeType: image.mimeType,
            }
          : {}),
      };

      const assistantMsgId = makeMessageId();
      const assistantPlaceholder: StoredMessage = {
        id: assistantMsgId,
        role: 'model',
        text: '',
        createdAt: Date.now(),
      };

      const existingMessages = activeSession?.messages ?? [];
      const apiMessages = buildApiMessages(
        existingMessages,
        text,
        config.limits.maxHistoryMessages
      );

      const targetSessionId = ensureSessionWithMessages(
        activeSessionId,
        userMsg,
        assistantPlaceholder
      );

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      setStreamingMsgId(assistantMsgId);

      let accumulated = '';
      await streamChat(
        {
          messages: apiMessages,
          ...(image
            ? {
                image: {
                  mimeType: image.mimeType,
                  base64: image.base64,
                },
              }
            : {}),
        },
        controller.signal,
        {
          onDelta: (delta) => {
            accumulated += delta;
            updateAssistantMessage(targetSessionId, assistantMsgId, (msg) => ({
              ...msg,
              text: accumulated,
              error: false,
            }));
          },
          onDone: () => {
            setIsStreaming(false);
            setStreamingMsgId(null);
            abortRef.current = null;
          },
          onError: (message) => {
            updateAssistantMessage(targetSessionId, assistantMsgId, (msg) => ({
              ...msg,
              text: accumulated ? `${accumulated}\n\n${message}` : message,
              error: !accumulated,
            }));
            setIsStreaming(false);
            setStreamingMsgId(null);
            abortRef.current = null;
          },
        }
      );
    },
    [
      activeSession?.messages,
      activeSessionId,
      config.limits.maxHistoryMessages,
      ensureSessionWithMessages,
      isStreaming,
      updateAssistantMessage,
    ]
  );

  const handleRetryFromMessage = useCallback(
    (assistantIndex: number) => {
      if (!activeSession || isStreaming) return;
      const prevUser = activeSession.messages[assistantIndex - 1];
      if (!prevUser || prevUser.role !== 'user' || !prevUser.text) return;
      void handleSend(prevUser.text);
    },
    [activeSession, handleSend, isStreaming]
  );

  const handleNewChat = useCallback(() => {
    if (isStreaming) handleStop();
    startNewChat();
  }, [handleStop, isStreaming, startNewChat]);

  const messages = activeSession?.messages ?? [];

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-app)]">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        appName={config.appName}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onNewChat={handleNewChat}
        onSelectSession={(id) => {
          if (isStreaming) handleStop();
          selectSession(id);
        }}
        onDeleteSession={deleteSession}
        itSupportContact={config.itSupportContact}
        onClearAll={clearAllSessions}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-surface)] px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] md:hidden"
              aria-label="เปิดเมนูประวัติแชท"
            >
              <Menu className="h-5 w-5" />
            </button>
            <img
              src="/favicon.svg"
              alt=""
              className="h-8 w-8 shrink-0 rounded-lg md:hidden"
            />
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-[var(--text-primary)] sm:text-base">
                {config.appName}
              </h1>
              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                ผู้ช่วยถาม-ตอบและแก้ปัญหาด้านเทคโนโลยีภายในองค์กร
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleNewChat}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] sm:px-3"
              title="เริ่มแชทใหม่"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">เริ่มแชทใหม่</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] text-[var(--text-primary)] transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
              aria-label={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
              title={theme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด'}
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        {/* Privacy notice banner */}
        <div className="shrink-0 border-b border-amber-200/80 bg-amber-50/90 px-3 py-2 text-xs text-amber-900 sm:px-5 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="mx-auto flex max-w-3xl items-start gap-2 sm:items-center">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 sm:mt-0 dark:text-amber-400" />
            <p className="leading-snug">{config.privacyNotice}</p>
          </div>
        </div>

        {/* Chat scroll area */}
        <div className="chat-scroll flex-1 overflow-y-auto px-3 py-5 sm:px-5">
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.length === 0 ? (
              <div className="space-y-6 pt-2 sm:pt-6">
                <div className="rounded-3xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-xs sm:p-7">
                  <div className="mb-3 flex items-center gap-3">
                    <img
                      src="/favicon.svg"
                      alt=""
                      className="h-11 w-11 rounded-2xl shadow-xs"
                    />
                    <div>
                      <h2 className="text-lg font-bold text-[var(--text-primary)] sm:text-xl">
                        {config.appName}
                      </h2>
                      <p className="text-xs text-[var(--accent-primary)] font-medium">
                        พร้อมช่วยแก้ปัญหาทีละขั้นตอน เข้าใจง่าย
                      </p>
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-[15px]">
                    {config.welcomeMessage}
                  </p>
                  {config.itSupportContact && (
                    <p className="mt-3 rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                      <strong className="text-[var(--text-primary)]">แอดมิน / ผู้ดูแลระบบ:</strong>{' '}
                      {config.itSupportContact}
                    </p>
                  )}
                </div>

                <div>
                  <p className="mb-2.5 px-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                    เลือกหมวดหมู่ปัญหาที่พบบ่อย
                  </p>
                  <SuggestedPrompts
                    categories={config.categories}
                    onPickPrompt={(prompt) => void handleSend(prompt)}
                    disabled={isStreaming}
                  />
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  streaming={isStreaming && msg.id === streamingMsgId}
                  onRetry={
                    msg.error && idx > 0
                      ? () => handleRetryFromMessage(idx)
                      : undefined
                  }
                />
              ))
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input composer */}
        <Composer
          maxMessageLength={config.limits.maxMessageLength}
          maxImageBytes={config.limits.maxImageBytes}
          isStreaming={isStreaming}
          onSend={(text, img) => void handleSend(text, img)}
          onStop={handleStop}
        />
      </main>
    </div>
  );
}
