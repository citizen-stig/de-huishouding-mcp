export interface NavEntry {
  name: string;
  page: string;
  group: string;
}

export interface Link {
  text: string;
  kind: 'document' | 'page' | 'external';
  url: string;
  docId?: string;
}

export interface Field {
  label: string;
  value: string;
}

export interface Table {
  headers: string[];
  rows: string[][];
  total: number;
  truncated: boolean;
}

export interface Card {
  title: string;
  description: string;
  info: string;
  link?: Link;
}

export interface Region {
  title: string;
  fields: Field[];
  tables: Table[];
  cards: Card[];
  links: Link[];
  text: string;
}

export interface SelectItem {
  id: string;
  label: string;
  selected: string;
  options: string[];
}

export interface PdfEmbed {
  url: string;
  text?: string;
  error?: string;
}

export interface PageContent {
  url: string;
  title: string;
  heading: string;
  vve: string;
  regions: Region[];
  selects: SelectItem[];
  pdfs: PdfEmbed[];
}

export interface ExtractOptions {
  maxRows: number;
  fetchAllRows: boolean;
}
