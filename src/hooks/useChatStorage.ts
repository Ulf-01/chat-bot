import { useCallback, useEffect, useState } from 'react';
import type { ChatSession, StoredMessage } from '../../shared/types.ts';

const STORAGE_KEY = 'it-assist-bot:sessions:v1';
const MAX_SESSIONS = 30;

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function loadSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ChatSession =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as ChatSession).id === 'string' &&
          typeof (item as ChatSession).title === 'string' &&
          Array.isArray((item as ChatSession).messages)
      )
      .slice(0, MAX_SESSIONS);
  } catch {
    return [];
  }
}

function saveSessionsSafely(sessions: ChatSession[]): void {
  const trimmed = sessions.slice(0, MAX_SESSIONS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Storage quota exceeded: retry without embedded image thumbnails so text history stays intact.
    try {
      const stripped = trimmed.map((s) => ({
        ...s,
        messages: s.messages.map(({ imagePreview: _preview, ...rest }) => rest),
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore if browser completely blocks storage (e.g., strict private mode)
    }
  }
}

function buildTitleFromMessage(text: string, hasImage: boolean): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean && hasImage) return 'วิเคราะห์รูปหน้าจอ Error';
  return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean || 'แชทใหม่';
}

export function useChatStorage() {
  const [sessions, setSessions] = useState<ChatSession[]>(loadSessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    const initial = loadSessions();
    return initial[0]?.id ?? null;
  });

  useEffect(() => {
    saveSessionsSafely(sessions);
  }, [sessions]);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? null;

  const startNewChat = useCallback(() => {
    setActiveSessionId(null);
  }, []);

  const selectSession = useCallback((id: string) => {
    setActiveSessionId(id);
  }, []);

  const deleteSession = useCallback(
    (id: string) => {
      setSessions((prev) => {
        const next = prev.filter((s) => s.id !== id);
        if (activeSessionId === id) {
          setActiveSessionId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [activeSessionId]
  );

  const clearAllSessions = useCallback(() => {
    setSessions([]);
    setActiveSessionId(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const ensureSessionWithMessages = useCallback(
    (
      existingId: string | null,
      userMessage: StoredMessage,
      assistantMessage: StoredMessage
    ): string => {
      const now = Date.now();
      if (existingId) {
        setSessions((prev) => {
          const idx = prev.findIndex((s) => s.id === existingId);
          if (idx === -1) {
            const newSession: ChatSession = {
              id: existingId,
              title: buildTitleFromMessage(userMessage.text, Boolean(userMessage.imagePreview)),
              createdAt: now,
              updatedAt: now,
              messages: [userMessage, assistantMessage],
            };
            return [newSession, ...prev].slice(0, MAX_SESSIONS);
          }
          const updated: ChatSession = {
            ...prev[idx],
            updatedAt: now,
            messages: [...prev[idx].messages, userMessage, assistantMessage],
          };
          const rest = prev.filter((s) => s.id !== existingId);
          return [updated, ...rest].slice(0, MAX_SESSIONS);
        });
        return existingId;
      }

      const newId = createSessionId();
      const newSession: ChatSession = {
        id: newId,
        title: buildTitleFromMessage(userMessage.text, Boolean(userMessage.imagePreview)),
        createdAt: now,
        updatedAt: now,
        messages: [userMessage, assistantMessage],
      };
      setSessions((prev) => [newSession, ...prev].slice(0, MAX_SESSIONS));
      setActiveSessionId(newId);
      return newId;
    },
    []
  );

  const updateAssistantMessage = useCallback(
    (
      sessionId: string,
      messageId: string,
      updater: (msg: StoredMessage) => StoredMessage
    ) => {
      setSessions((prev) =>
        prev.map((session) => {
          if (session.id !== sessionId) return session;
          return {
            ...session,
            updatedAt: Date.now(),
            messages: session.messages.map((msg) =>
              msg.id === messageId ? updater(msg) : msg
            ),
          };
        })
      );
    },
    []
  );

  return {
    sessions,
    activeSession,
    activeSessionId,
    startNewChat,
    selectSession,
    deleteSession,
    clearAllSessions,
    ensureSessionWithMessages,
    updateAssistantMessage,
  };
}
