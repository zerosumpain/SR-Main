/** Text from a PDF we fetched, with the parser the site already uses for Drive files. */

const MAX_PAGES = 400;

export async function pdfText(buf: Buffer): Promise<string> {
  // Loaded on demand: pdf.js is large and most steps never meet a PDF.
  // No page-image reading here: that is a model call, and reading a page costs none.
  const { extractPdf } = await import('$lib/jkai/extract/pdf');
  const { text } = await extractPdf(buf, { maxPages: MAX_PAGES });
  return text.trim();
}
