import { estimateTokenCount } from '../../shared/utils/vector-math';
import type { ParsedPage } from '../parsers/parser.interface';
import type { ChunkingContext, DocumentChunkDraft } from './chunker.interface';

export interface SlideChunkerOptions {
  maxChars?: number;
  overlapChars?: number;
  repeatThresholdRatio?: number;
}

const BARE_PAGE_NUMBER_REGEX = /^(?:slide\s*)?\d+(?:\s*[/|]\s*\d+)?$/i;

function normalizeForFrequency(line: string): string {
  return line.replace(/\s+/g, ' ').trim().toLowerCase();
}

function detectRepeatedHeadersFooters(
  slideLinesList: string[][],
  thresholdRatio: number,
): Set<string> {
  if (slideLinesList.length < 3) {
    return new Set<string>();
  }

  const counts = new Map<string, number>();

  for (const lines of slideLinesList) {
    if (lines.length === 0) continue;

    const edgeCandidates = new Set<string>();
    const topLines = lines.slice(0, 2);
    const bottomLines = lines.slice(-2);

    for (const candidate of [...topLines, ...bottomLines]) {
      const normalized = normalizeForFrequency(candidate);
      if (normalized.length > 0 && normalized.length <= 120) {
        edgeCandidates.add(normalized);
      }
    }

    for (const key of edgeCandidates) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  const minOccurrences = Math.ceil(slideLinesList.length * thresholdRatio);
  const repeated = new Set<string>();
  for (const [line, count] of counts.entries()) {
    if (count >= minOccurrences) {
      repeated.add(line);
    }
  }

  return repeated;
}

function splitDenseSlide(text: string, maxChars: number, overlapChars: number): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) {
    return trimmed.length > 0 ? [trimmed] : [];
  }

  const lines = trimmed.split('\n');
  const pieces: string[] = [];
  let current = '';

  for (const line of lines) {
    const candidate = current.length === 0 ? line : `${current}\n${line}`;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current.trim().length > 0) {
        pieces.push(current.trim());
        const tail = overlapChars > 0 ? current.slice(-overlapChars).trim() : '';
        if (tail.length > 0 && `${tail}\n${line}`.length <= maxChars) {
          current = `${tail}\n${line}`;
          continue;
        }
        current = '';
      }

      if (line.length <= maxChars) {
        current = line;
      } else {
        let start = 0;
        while (start < line.length) {
          const end = Math.min(start + maxChars, line.length);
          pieces.push(line.slice(start, end).trim());
          if (end === line.length) break;
          start = Math.max(start + 1, end - overlapChars);
        }
      }
    }
  }

  if (current.trim().length > 0) {
    pieces.push(current.trim());
  }

  return pieces;
}

export function chunkSlideDocument(
  pages: ParsedPage[],
  context: ChunkingContext,
  options: SlideChunkerOptions = {},
): DocumentChunkDraft[] {
  const maxChars = options.maxChars ?? 2000;
  const overlapChars = options.overlapChars ?? 180;
  const repeatThresholdRatio = options.repeatThresholdRatio ?? 0.4;

  const nonEmptySlides = pages.map((page) => ({
    pageNumber: page.pageNumber,
    lines: page.text
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
  }));

  const repeatedEdgeLines = detectRepeatedHeadersFooters(
    nonEmptySlides.map((s) => s.lines),
    repeatThresholdRatio,
  );

  const chunks: DocumentChunkDraft[] = [];
  let chunkIndex = 0;

  for (const slide of nonEmptySlides) {
    const cleanedLines = slide.lines.filter((line) => {
      if (BARE_PAGE_NUMBER_REGEX.test(line)) {
        return false;
      }
      if (repeatedEdgeLines.has(normalizeForFrequency(line))) {
        return false;
      }
      return true;
    });

    if (cleanedLines.length === 0) {
      // Skip blank / image-only / header-only slides safely
      continue;
    }

    const slideHeading = cleanedLines[0]?.replace(/^#{1,4}\s+/, '').trim() ?? null;
    const slideContent = cleanedLines.join('\n').trim();
    const parts = splitDenseSlide(slideContent, maxChars, overlapChars);

    for (const part of parts) {
      if (!part) continue;
      chunks.push({
        chunkIndex,
        content: part,
        tokenCount: estimateTokenCount(part),
        pageNumber: slide.pageNumber,
        slideNumber: slide.pageNumber,
        sectionHeading: slideHeading,
        metadata: {
          docType: context.docType,
          title: context.title,
          courseId: context.courseId,
          slideNumber: slide.pageNumber,
        },
      });
      chunkIndex += 1;
    }
  }

  return chunks;
}
