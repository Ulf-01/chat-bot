import { MessageSquare, Plus, Trash2, X } from 'lucide-react';
import type { ChatSession } from '../../shared/types.ts';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  appName: string;
  sessions: ChatSession[];
  activeSessionId: string | null;
  itSupportContact?: string;
  onNewChat: () => void;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onClearAll: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'เมื่อสักครู่';
  if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ชั่วโมงที่แล้ว`;
  const date = new Date(timestamp);
  return date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
}

export function Sidebar({
  open,
  onClose,
  appName,
  sessions,
  activeSessionId,
  itSupportContact,
  onNewChat,
  onSelectSession,
  onDeleteSession,
  onClearAll,
}: SidebarProps) {
  const handleClear = () => {
    if (sessions.length === 0) return;
    if (window.confirm('ต้องการล้างประวัติแชททั้งหมดในเครื่องนี้ใช่หรือไม่?')) {
      onClearAll();
    }
  };

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/45 backdrop-blur-[1px] md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 max-w-[82vw] flex-col border-r border-[var(--border-color)] bg-[var(--bg-surface)] transition-transform duration-200 ease-out md:static md:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="ประวัติการสนทนา"
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--border-color)] px-4">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <img
              src="/favicon.svg"
              alt=""
              className="h-8 w-8 shrink-0 rounded-lg"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                {appName}
              </p>
              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                ประวัติแชทในเครื่องนี้
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] md:hidden"
            aria-label="ปิดเมนูประวัติแชท"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[var(--accent-hover)] active:scale-[0.99]"
          >
            <Plus className="h-4 w-4" />
            <span>เริ่มแชทใหม่</span>
          </button>
        </div>

        <div className="chat-scroll flex-1 overflow-y-auto px-3 pb-3">
          {sessions.length === 0 ? (
            <div className="mt-8 rounded-xl border border-dashed border-[var(--border-color)] p-4 text-center">
              <MessageSquare className="mx-auto mb-2 h-6 w-6 text-[var(--text-secondary)] opacity-60" />
              <p className="text-xs text-[var(--text-secondary)]">
                ยังไม่มีประวัติการสนทนา
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)] opacity-80">
                ข้อความจะถูกเก็บไว้เฉพาะในอุปกรณ์ของคุณ
              </p>
            </div>
          ) : (
            <ul className="space-y-1">
              {sessions.map((session) => {
                const isActive = session.id === activeSessionId;
                return (
                  <li key={session.id} className="group relative flex items-center">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSession(session.id);
                        onClose();
                      }}
                      className={`flex w-full flex-col rounded-xl px-3 py-2.5 pr-9 text-left transition ${
                        isActive
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <span className="truncate text-sm font-medium">
                        {session.title}
                      </span>
                      <span className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                        {formatRelativeTime(session.updatedAt)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSession(session.id);
                      }}
                      className="absolute right-2 rounded-lg p-1.5 text-[var(--text-secondary)] opacity-80 transition hover:bg-red-50 hover:text-red-600 md:opacity-0 md:group-hover:opacity-100 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      aria-label={`ลบแชท ${session.title}`}
                      title="ลบแชทนี้"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-2 border-t border-[var(--border-color)] p-3">
          {itSupportContact && (
            <div className="rounded-lg bg-[var(--bg-subtle)]/70 px-3 py-2 text-[11px] leading-snug text-[var(--text-secondary)]">
              <p className="font-semibold text-[var(--text-primary)]">แอดมิน / ผู้ดูแลระบบ</p>
              <p className="mt-0.5 break-words">{itSupportContact}</p>
            </div>
          )}
          <button
            type="button"
            onClick={handleClear}
            disabled={sessions.length === 0}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-45 dark:hover:bg-red-950/40 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>ล้างประวัติแชททั้งหมด</span>
          </button>
        </div>
      </aside>
    </>
  );
}
