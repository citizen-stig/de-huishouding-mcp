/**
 * pdf.js expects a few browser graphics classes at load time and otherwise pulls them
 * from a native canvas module (one binary per operating system). They are only used to
 * draw pages; text extraction never calls them. Minimal stand-ins let the library load
 * everywhere without native code, which keeps the extension bundle cross-platform.
 */
function installGraphicsStubs(): void {
  const g = globalThis as Record<string, unknown>;
  g.DOMMatrix ??= class DOMMatrix {
    a = 1; b = 0; c = 0; d = 1; e = 0; f = 0;
    multiplySelf() { return this; }
    preMultiplySelf() { return this; }
    translateSelf() { return this; }
    scaleSelf() { return this; }
    invertSelf() { return this; }
    translate() { return this; }
    scale() { return this; }
  };
  g.ImageData ??= class ImageData {};
  g.Path2D ??= class Path2D {};
}

type PdfParse = typeof import('pdf-parse');
let lib: Promise<PdfParse> | undefined;

/** Loads the PDF library on first use, so a problem with it cannot stop the server from starting. */
function load(): Promise<PdfParse> {
  installGraphicsStubs();
  lib ??= import('pdf-parse');
  lib.catch(() => (lib = undefined));
  return lib;
}

export async function pdfToText(data: Buffer | Uint8Array): Promise<string> {
  const { PDFParse } = await load();
  const parser = new PDFParse({ data: new Uint8Array(data) });
  try {
    const result = await parser.getText();
    return result.text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  } finally {
    await parser.destroy();
  }
}
