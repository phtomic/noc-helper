import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="my-2.5 overflow-hidden rounded-lg border border-noc-border bg-[#070b14]">
      <div className="flex items-center justify-between border-b border-noc-border bg-noc-surface/80 px-3 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-wider text-noc-muted">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-slate-200">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={key++} className="font-semibold text-noc-text">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={key++}
          className="rounded border border-noc-border bg-noc-bg px-1.5 py-0.5 font-mono text-[12px] text-sky-300"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

/**
 * Renderizador Markdown seguro (sem dangerouslySetInnerHTML), com suporte a
 * blocos de código copiáveis, listas, títulos, negrito e código inline.
 */
export function MarkdownMessage({ content }: { content: string }) {
  const parts: ReactNode[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\r?\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let blockKey = 0;

  const renderTextBlock = (text: string) => {
    const lines = text.split(/\r?\n/);
    return lines.map((line, i) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return <div key={`sp-${blockKey}-${i}`} className="h-1.5" />;
      }
      if (trimmed.startsWith('### ')) {
        return (
          <h4 key={`h3-${blockKey}-${i}`} className="mt-2.5 text-sm font-bold text-noc-text">
            {renderInline(trimmed.slice(4))}
          </h4>
        );
      }
      if (trimmed.startsWith('## ')) {
        return (
          <h3 key={`h2-${blockKey}-${i}`} className="mt-3 text-base font-bold text-noc-text">
            {renderInline(trimmed.slice(3))}
          </h3>
        );
      }
      if (trimmed.startsWith('# ')) {
        return (
          <h2 key={`h1-${blockKey}-${i}`} className="mt-3 text-base font-bold text-noc-text">
            {renderInline(trimmed.slice(2))}
          </h2>
        );
      }
      if (/^[-*]\s+/.test(trimmed)) {
        return (
          <div key={`ul-${blockKey}-${i}`} className="flex gap-2 pl-1">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
            <span className="flex-1">{renderInline(trimmed.replace(/^[-*]\s+/, ''))}</span>
          </div>
        );
      }
      if (/^\d+\.\s+/.test(trimmed)) {
        const numMatch = /^(\d+\.)\s+(.*)$/.exec(trimmed);
        return (
          <div key={`ol-${blockKey}-${i}`} className="flex gap-2 pl-1">
            <span className="shrink-0 font-semibold text-sky-400">{numMatch?.[1]}</span>
            <span className="flex-1">{renderInline(numMatch?.[2] ?? trimmed)}</span>
          </div>
        );
      }
      return (
        <p key={`p-${blockKey}-${i}`} className="leading-relaxed">
          {renderInline(line)}
        </p>
      );
    });
  };

  while ((match = fenceRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <div key={`txt-${blockKey++}`} className="space-y-1">
          {renderTextBlock(content.slice(lastIndex, match.index))}
        </div>,
      );
    }
    parts.push(<CodeBlock key={`code-${blockKey++}`} language={match[1]} code={match[2].replace(/\n$/, '')} />);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    parts.push(
      <div key={`txt-${blockKey++}`} className="space-y-1">
        {renderTextBlock(content.slice(lastIndex))}
      </div>,
    );
  }

  return <div className="space-y-1 text-sm text-noc-text break-words">{parts}</div>;
}
