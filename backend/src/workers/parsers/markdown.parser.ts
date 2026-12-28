import fsp from 'node:fs/promises';
import type { DocumentParser, ParsedDocument, ParsedPage } from './parser.interface';

const PAGE_MARKER_REGEX = /<!--\s*page:\s*(\d+)\s*-->/gi;

export class MarkdownParser implements DocumentParser {
  async parse(filePath: string): Promise<ParsedDocument> {
    const raw = await fsp.readFile(filePath, 'utf-8');
    const normalized = raw.replace(/\r\n/g, '\n').trim();

    if (normalized.length === 0) {
      return { pages: [], totalPages: 0 };
    }

    const matches = Array.from(normalized.matchAll(PAGE_MARKER_REGEX));
    if (matches.length === 0) {
      return {
        pages: [{ pageNumber: 1, text: normalized }],
        totalPages: 1,
      };
    }

    const pages: ParsedPage[] = [];
    for (let i = 0; i < matches.length; i++) {
      const current = matches[i];
      if (!current || current.index === undefined) continue;

      const pageNumber = Number.parseInt(current[1] ?? '1', 10);
      const start = current.index + current[0].length;
      const next = matches[i + 1];
      const end = next?.index ?? normalized.length;
      const text = normalized.slice(start, end).trim();

      if (text.length > 0) {
        pages.push({
          pageNumber: Number.isFinite(pageNumber) && pageNumber > 0 ? pageNumber : i + 1,
          text,
        });
      }
    }

    return {
      pages,
      totalPages: pages.length,
    };
  }
}
