export interface ParsedPage {
  pageNumber: number;
  text: string;
}

export interface ParsedDocument {
  pages: ParsedPage[];
  totalPages: number;
}

export interface DocumentParser {
  parse(filePath: string): Promise<ParsedDocument>;
}
