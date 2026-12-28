import fsp from 'node:fs/promises';
import { PDFParse } from 'pdf-parse';
import type { DocumentParser, ParsedDocument, ParsedPage } from './parser.interface';

export class PdfParser implements DocumentParser {
  async parse(filePath: string): Promise<ParsedDocument> {
    const buffer = await fsp.readFile(filePath);
    const parser = new PDFParse({ data: buffer });

    try {
      const result = await parser.getText();
      const pages: ParsedPage[] = result.pages.map((page) => ({
        pageNumber: page.num,
        text: page.text.replace(/\r\n/g, '\n').trim(),
      }));

      return {
        pages,
        totalPages: result.total,
      };
    } finally {
      await parser.destroy();
    }
  }
}
