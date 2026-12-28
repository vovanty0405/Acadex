import type { ReactNode } from 'react';
import katex from 'katex';
import { FileText } from 'lucide-react';
import type { CitationItem } from '../../types/api';

interface MarkdownContentProps {
  content: string;
  citations: CitationItem[];
  onSelectCitation: (citation: CitationItem) => void;
  isStreaming?: boolean;
}

function renderKatexHtml(expr: string, displayMode: boolean): string {
  return katex.renderToString(expr.trim(), {
    displayMode,
    throwOnError: false,
    strict: false,
    trust: false,
  });
}

function isLikelyCurrency(expr: string): boolean {
  return /^\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?$/.test(expr.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  return /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(trimmed);
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

function findMatchingCitation(
  labelText: string,
  citations: CitationItem[],
): CitationItem | null {
  const normalized = labelText.trim().toLowerCase();
  const exact = citations.find(
    (c) =>
      c.citationLabel.toLowerCase() === normalized ||
      c.citationLabel.toLowerCase().includes(normalized) ||
      normalized.includes(c.originalFilename.toLowerCase()),
  );
  if (exact) return exact;

  // Match page/slide number + partial filename
  const pageMatch = normalized.match(/(?:trang|page|slide)\s*(\d+)/);
  if (pageMatch) {
    const num = Number(pageMatch[1]);
    const byNum = citations.find((c) => c.pageNumber === num || c.slideNumber === num);
    if (byNum) return byNum;
  }

  return null;
}

function renderInline(
  text: string,
  citations: CitationItem[],
  onSelectCitation: (citation: CitationItem) => void,
  keyPrefix: string,
  depth = 0,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Matches: [file.pdf - Trang X], $$math$$, \(math\), $math$, **bold**, `code`, *italic*
  const pattern =
    /(\[[^\]\n]+\.(?:pdf|docx?|pptx?|md)[^\]\n]*\]|\$\$[^$\n]+\$\$|\\\((?:[^\\]|\\[^)])+\\\)|(?<!\\)\$(?!\s)(?:\\\$|[^$\n])+?(?<!\s)\$|\*\*(?:(?!\*\*).)+\*\*|`[^`\n]+`|\*[^*\n]+\*)/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const tokenKey = `${keyPrefix}-${idx++}`;

    if (token.startsWith('[') && token.endsWith(']')) {
      const inner = token.slice(1, -1);
      const matched = findMatchingCitation(inner, citations);
      if (matched) {
        nodes.push(
          <button
            key={tokenKey}
            type="button"
            onClick={() => onSelectCitation(matched)}
            className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-blue-500/30 bg-blue-500/10 px-1.5 py-0.5 align-baseline text-[11px] font-medium text-blue-700 transition hover:border-blue-500/60 hover:bg-blue-500/20 dark:text-blue-300"
            title={`Xem nguồn trích dẫn gốc: ${matched.citationLabel}`}
          >
            <FileText className="h-3 w-3 shrink-0" />
            <span>{inner}</span>
          </button>,
        );
      } else {
        nodes.push(
          <span
            key={tokenKey}
            className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-[#334155] dark:bg-[#1E293B] dark:text-slate-300"
          >
            <FileText className="h-3 w-3 shrink-0" />
            <span>{inner}</span>
          </span>,
        );
      }
    } else if (token.startsWith('$$') && token.endsWith('$$') && token.length > 4) {
      const expr = token.slice(2, -2);
      nodes.push(
        <span
          key={tokenKey}
          className="inline-block max-w-full overflow-x-auto align-middle text-slate-900 dark:text-slate-100"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, false) }}
        />,
      );
    } else if (token.startsWith('\\(') && token.endsWith('\\)') && token.length > 4) {
      const expr = token.slice(2, -2);
      nodes.push(
        <span
          key={tokenKey}
          className="align-baseline text-slate-900 dark:text-slate-100"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, false) }}
        />,
      );
    } else if (token.startsWith('$') && token.endsWith('$') && token.length > 2) {
      const expr = token.slice(1, -1);
      if (isLikelyCurrency(expr)) {
        nodes.push(token);
      } else {
        nodes.push(
          <span
            key={tokenKey}
            className="align-baseline text-slate-900 dark:text-slate-100"
            dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, false) }}
          />,
        );
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong key={tokenKey} className="font-semibold text-slate-900 dark:text-white">
          {depth < 3
            ? renderInline(inner, citations, onSelectCitation, `${tokenKey}-b`, depth + 1)
            : inner}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={tokenKey}
          className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[12px] text-slate-800 dark:bg-[#0B1120] dark:text-cyan-300"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      const inner = token.slice(1, -1);
      nodes.push(
        <em key={tokenKey} className="italic">
          {depth < 3
            ? renderInline(inner, citations, onSelectCitation, `${tokenKey}-i`, depth + 1)
            : inner}
        </em>,
      );
    } else {
      nodes.push(token);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function MarkdownContent({
  content,
  citations,
  onSelectCitation,
  isStreaming = false,
}: MarkdownContentProps) {
  const lines = content.split(/\r?\n/);
  const elements: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    // Code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      const lang = trimmed.slice(3).trim();
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      i += 1;
      elements.push(
        <div
          key={`code-${i}`}
          className="my-2.5 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 dark:border-[#1E293B] dark:bg-[#070B14]"
        >
          {lang && (
            <div className="border-b border-slate-700/60 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-slate-100">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>,
      );
      continue;
    }

    // Display math block: $$...$$ or \[...\] (single-line & multi-line)
    if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length > 4) {
      const expr = trimmed.slice(2, -2);
      elements.push(
        <div
          key={`math-${i}`}
          className="my-2 overflow-x-auto py-1 text-slate-900 dark:text-slate-100"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, true) }}
        />,
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('\\[') && trimmed.endsWith('\\]') && trimmed.length > 4) {
      const expr = trimmed.slice(2, -2);
      elements.push(
        <div
          key={`math-${i}`}
          className="my-2 overflow-x-auto py-1 text-slate-900 dark:text-slate-100"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, true) }}
        />,
      );
      i += 1;
      continue;
    }

    if (trimmed === '$$' || (trimmed.startsWith('$$') && !trimmed.slice(2).includes('$$'))) {
      const mathLines: string[] = [];
      const startIdx = i;
      const afterOpen = trimmed.slice(2).trim();
      if (afterOpen) mathLines.push(afterOpen);
      i += 1;
      while (i < lines.length) {
        const cur = (lines[i] ?? '').trim();
        if (cur.endsWith('$$')) {
          const beforeClose = cur.slice(0, -2).trim();
          if (beforeClose) mathLines.push(beforeClose);
          i += 1;
          break;
        }
        mathLines.push(lines[i] ?? '');
        i += 1;
      }
      elements.push(
        <div
          key={`math-${startIdx}`}
          className="my-2 overflow-x-auto py-1 text-slate-900 dark:text-slate-100"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(mathLines.join('\n'), true) }}
        />,
      );
      continue;
    }

    if (trimmed === '\\[' || (trimmed.startsWith('\\[') && !trimmed.includes('\\]'))) {
      const mathLines: string[] = [];
      const startIdx = i;
      const afterOpen = trimmed.slice(2).trim();
      if (afterOpen) mathLines.push(afterOpen);
      i += 1;
      while (i < lines.length) {
        const cur = (lines[i] ?? '').trim();
        if (cur.endsWith('\\]')) {
          const beforeClose = cur.slice(0, -2).trim();
          if (beforeClose) mathLines.push(beforeClose);
          i += 1;
          break;
        }
        mathLines.push(lines[i] ?? '');
        i += 1;
      }
      elements.push(
        <div
          key={`math-${startIdx}`}
          className="my-2 overflow-x-auto py-1 text-slate-900 dark:text-slate-100"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(mathLines.join('\n'), true) }}
        />,
      );
      continue;
    }

    // Blank line
    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      elements.push(<hr key={`hr-${i}`} className="my-3 border-slate-200 dark:border-[#1E293B]" />);
      i += 1;
      continue;
    }

    // Headings (H1 - H6)
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1]?.length ?? 3;
      const text = headingMatch[2] ?? '';
      const sizeClass =
        level === 1
          ? 'mt-3 mb-1.5 text-base font-bold'
          : level === 2
            ? 'mt-3 mb-1 text-sm font-bold'
            : level === 3
              ? 'mt-2.5 mb-1 text-[13.5px] font-semibold'
              : level === 4
                ? 'mt-2 mb-1 text-[13px] font-semibold'
                : level === 5
                  ? 'mt-2 mb-0.5 text-xs font-semibold uppercase tracking-wide'
                  : 'mt-1.5 mb-0.5 text-xs font-medium';
      elements.push(
        <h4 key={`h-${i}`} className={`${sizeClass} text-slate-900 dark:text-white`}>
          {renderInline(text, citations, onSelectCitation, `h-${i}`)}
        </h4>,
      );
      i += 1;
      continue;
    }

    // Markdown table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? '')) {
      const startIdx = i;
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && (lines[i] ?? '').trim().includes('|')) {
        bodyRows.push(splitTableRow(lines[i] ?? ''));
        i += 1;
      }
      elements.push(
        <div
          key={`tbl-${startIdx}`}
          className="my-2.5 overflow-x-auto rounded-xl border border-slate-200 dark:border-[#1E293B]"
        >
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-200">
              <tr>
                {headers.map((cell, cIdx) => (
                  <th key={`th-${startIdx}-${cIdx}`} className="px-3 py-2 font-semibold">
                    {renderInline(cell, citations, onSelectCitation, `th-${startIdx}-${cIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E293B]">
              {bodyRows.map((row, rIdx) => (
                <tr key={`tr-${startIdx}-${rIdx}`} className="hover:bg-slate-50/70 dark:hover:bg-[#0B1120]/40">
                  {headers.map((_h, cIdx) => (
                    <td
                      key={`td-${startIdx}-${rIdx}-${cIdx}`}
                      className="px-3 py-2 text-slate-700 dark:text-slate-200"
                    >
                      {renderInline(
                        row[cIdx] ?? '',
                        citations,
                        onSelectCitation,
                        `td-${startIdx}-${rIdx}-${cIdx}`,
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Bullet list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^\s*[-*•]\s+/, ''));
        i += 1;
      }
      elements.push(
        <ul
          key={`ul-${startIdx}`}
          className="my-1.5 list-disc space-y-1 pl-5 text-slate-700 dark:text-slate-200"
        >
          {items.map((item, idx) => (
            <li key={`li-${startIdx}-${idx}`} className="leading-relaxed">
              {renderInline(item, citations, onSelectCitation, `ul-${startIdx}-${idx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      elements.push(
        <ol
          key={`ol-${startIdx}`}
          className="my-1.5 list-decimal space-y-1 pl-5 text-slate-700 dark:text-slate-200"
        >
          {items.map((item, idx) => (
            <li key={`oli-${startIdx}-${idx}`} className="leading-relaxed">
              {renderInline(item, citations, onSelectCitation, `ol-${startIdx}-${idx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Regular paragraph
    elements.push(
      <p key={`p-${i}`} className="my-1.5 leading-relaxed text-slate-700 dark:text-slate-200">
        {renderInline(line, citations, onSelectCitation, `p-${i}`)}
      </p>,
    );
    i += 1;
  }

  return (
    <div className="space-y-0.5 text-[13.5px]">
      {elements}
      {isStreaming && (
        <span
          className="ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 rounded-xs bg-blue-500 animate-blink"
          aria-hidden="true"
        />
      )}
    </div>
  );
}
