import { Check, Copy } from 'lucide-react';
import { isValidElement, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import { sanitizeMarkdownUrl } from '../../shared/validation.ts';

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);

  const codeEl = isValidElement<{ className?: string; children?: ReactNode }>(children)
    ? children
    : null;
  const className = codeEl?.props.className ?? '';
  const langMatch = /language-([a-zA-Z0-9_-]+)/.exec(className);
  const language = langMatch?.[1] ?? 'text';
  const rawCode = extractText(codeEl?.props.children ?? children).replace(/\n$/, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS origins
    }
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-700/80 bg-slate-800/90 px-3 py-1.5">
        <span className="text-[11px] font-medium uppercase tracking-wide text-slate-300">
          {language}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700"
          aria-label="คัดลอกโค้ด"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-300">คัดลอกแล้ว</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>คัดลอกโค้ด</span>
            </>
          )}
        </button>
      </div>
      <pre className="chat-scroll overflow-x-auto p-3 text-xs leading-relaxed sm:text-[13px]">
        {children}
      </pre>
    </div>
  );
}

interface MarkdownContentProps {
  content: string;
  streaming?: boolean;
}

export function MarkdownContent({ content, streaming }: MarkdownContentProps) {
  return (
    <div className="markdown-body break-words text-sm sm:text-[15px]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        urlTransform={sanitizeMarkdownUrl}
        components={{
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className && className.includes('language-'));
            if (isBlock) {
              return (
                <code className={className} {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code
                className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[0.88em] text-[var(--accent-primary)]"
                {...props}
              >
                {children}
              </code>
            );
          },
          a: ({ href, children }) => {
            if (!href) return <span>{children}</span>;
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
      {streaming && <span className="streaming-cursor" aria-label="กำลังพิมพ์" />}
    </div>
  );
}
