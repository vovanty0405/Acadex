import path from 'node:path';
import { BadRequestError } from '../../shared/errors/app-error';
import { DocxParser } from './docx.parser';
import { MarkdownParser } from './markdown.parser';
import type { DocumentParser } from './parser.interface';
import { PdfParser } from './pdf.parser';

const pdfParser = new PdfParser();
const docxParser = new DocxParser();
const markdownParser = new MarkdownParser();

export function resolveDocumentParser(filePath: string, mimeType?: string): DocumentParser {
  const ext = path.extname(filePath).toLowerCase();
  const normalizedMime = (mimeType ?? '').toLowerCase();

  if (ext === '.pdf' || normalizedMime === 'application/pdf') {
    return pdfParser;
  }

  if (
    ext === '.docx' ||
    normalizedMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return docxParser;
  }

  if (
    ext === '.md' ||
    ext === '.markdown' ||
    ext === '.txt' ||
    normalizedMime === 'text/markdown' ||
    normalizedMime === 'text/plain'
  ) {
    return markdownParser;
  }

  throw new BadRequestError(
    `Unsupported document format (ext: "${ext || 'none'}", mime: "${mimeType ?? 'unknown'}")`,
  );
}
