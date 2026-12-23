import { Laptop, Mail, Printer, Wifi } from 'lucide-react';
import type { SuggestedCategory } from '../../shared/types.ts';

interface SuggestedPromptsProps {
  categories: SuggestedCategory[];
  onPickPrompt: (prompt: string) => void;
  disabled?: boolean;
}

const CATEGORY_ICON = {
  wifi: Wifi,
  printer: Printer,
  email: Mail,
  software: Laptop,
} as const;

export function SuggestedPrompts({
  categories,
  onPickPrompt,
  disabled,
}: SuggestedPromptsProps) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {categories.map((cat) => {
        const Icon = CATEGORY_ICON[cat.id] ?? Laptop;
        return (
          <div
            key={cat.id}
            className="flex flex-col rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-xs"
          >
            <div className="mb-2.5 flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {cat.title}
                </h3>
                <p className="truncate text-xs text-[var(--text-secondary)]">
                  {cat.description}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              {cat.items.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={disabled}
                  onClick={() => onPickPrompt(item.prompt)}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)]/60 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-50 sm:text-[13px]"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
