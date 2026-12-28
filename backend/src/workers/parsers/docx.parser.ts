import mammoth from 'mammoth';
import type { DocumentParser, ParsedDocument } from './parser.interface';

export class DocxParser implements DocumentParser {
  async parse(filePath: string): Promise<ParsedDocument> {
    const result = await mammoth.extractRawText({ path: filePath });
    const text = result.value.replace(/\r\n/g, '\n').trim();

    if (text.length === 0) {
      return { pages: [], totalPages: 0 };
    }

    return {
      pages: [{ pageNumber: 1, text }],
      totalPages: 1,
    };
  }
}
