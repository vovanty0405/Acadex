import { estimateTokenCount } from '../../shared/utils/vector-math';
import type { ParsedPage } from '../parsers/parser.interface';
import type { ChunkingContext, DocumentChunkDraft } from './chunker.interface';

export interface RegulationChunkerOptions {
  maxChars?: number;
  overlapChars?: number;
}

const HEADING_REGEX =
  /^(?:#{1,4}\s+.+|(?:CHƯƠNG|Chương)\s+[IVXLCDM\d]+.*|(?:MỤC|Mục)\s+\d+.*|(?:ĐIỀU|Điều)\s+\d+[.:]?\s*.*)$/;

function splitByMaxLength(text: string, maxChars: number, overlapChars: number): string[] {
  const cleaned = text.trim();
  if (cleaned.length <= maxChars) {
    return cleaned.length > 0 ? [cleaned] : [];
  }

  const separators = ['\n\n', '\n', '. ', ' '];

  for (const sep of separators) {
    const parts = cleaned.split(sep);
    if (parts.length <= 1) continue;

    const chunks: string[] = [];
    let current = '';

    for (const part of parts) {
      const piece = part.trim();
      if (!piece) continue;

      const candidate = current.length === 0 ? piece : `${current}${sep}${piece}`;
      if (candidate.length <= maxChars) {
        current = candidate;
      } else {
        if (current.length > 0) {
          chunks.push(current.trim());
          const tail = overlapChars > 0 ? current.slice(-overlapChars).trim() : '';
          if (tail.length > 0 && `${tail}${sep}${piece}`.length <= maxChars) {
            current = `${tail}${sep}${piece}`;
            continue;
          }
          current = '';
        }

        if (piece.length <= maxChars) {
          current = piece;
        } else if (sep === ' ') {
          let start = 0;
          while (start < piece.length) {
            const end = Math.min(start + maxChars, piece.length);
            chunks.push(piece.slice(start, end).trim());
            if (end === piece.length) break;
            start = Math.max(start + 1, end - overlapChars);
          }
        } else {
          chunks.push(...splitByMaxLength(piece, maxChars, overlapChars));
        }
      }
    }

    if (current.trim().length > 0) {
      chunks.push(current.trim());
    }

    if (chunks.length > 0) {
      return chunks;
    }
  }

  // Fallback hard split
  const result: string[] = [];
  let offset = 0;
  while (offset < cleaned.length) {
    const end = Math.min(offset + maxChars, cleaned.length);
    result.push(cleaned.slice(offset, end).trim());
    if (end === cleaned.length) break;
    offset = Math.max(offset + 1, end - overlapChars);
  }
  return result;
}

export function chunkRegulationDocument(
  pages: ParsedPage[],
  context: ChunkingContext,
  options: RegulationChunkerOptions = {},
): DocumentChunkDraft[] {
  const maxChars = options.maxChars ?? 1800;
  const overlapChars = options.overlapChars ?? 200;

  const chunks: DocumentChunkDraft[] = [];
  let activeHeading: string | null = null;
  let chunkIndex = 0;

  for (const page of pages) {
    const normalized = page.text.replace(/\r\n/g, '\n').trim();
    if (!normalized) continue;

    const lines = normalized.split('\n');
    const sections: Array<{ heading: string | null; lines: string[] }> = [];
    let currentSection: { heading: string | null; lines: string[] } = {
      heading: activeHeading,
      lines: [],
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (currentSection.lines.length > 0) {
          currentSection.lines.push('');
        }
        continue;
      }

      if (HEADING_REGEX.test(line)) {
        if (currentSection.lines.some((l) => l.trim().length > 0)) {
          sections.push(currentSection);
        }
        activeHeading = line.replace(/^#{1,4}\s+/, '').trim();
        currentSection = { heading: activeHeading, lines: [line] };
      } else {
        currentSection.lines.push(line);
      }
    }

    if (currentSection.lines.some((l) => l.trim().length > 0)) {
      sections.push(currentSection);
    }

    for (const section of sections) {
      const sectionText = section.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      if (!sectionText) continue;

      const splitPieces = splitByMaxLength(sectionText, maxChars, overlapChars);
      for (const content of splitPieces) {
        if (!content) continue;
        chunks.push({
          chunkIndex,
          content,
          tokenCount: estimateTokenCount(content),
          pageNumber: page.pageNumber,
          slideNumber: null,
          sectionHeading: section.heading,
          metadata: {
            docType: context.docType,
            title: context.title,
            accessScope: context.accessScope,
          },
        });
        chunkIndex += 1;
      }
    }
  }

  return chunks;
}
