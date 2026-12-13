import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerURL from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerURL

export interface PdfExtractionResult {
  text: string
  pageCount: number
}

export interface PdfPagesResult {
  pages: string[]
  pageCount: number
}

async function extractPages(file: File): Promise<string[]> {
  if (!file.size) throw new Error('PDF 文件为空')
  if (file.size > 50 * 1024 * 1024) throw new Error('PDF 文件不能超过 50 MB')
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
  })
  try {
    const pdf = await task.promise
    const pages: string[] = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      try {
        const content = await page.getTextContent()
        pages.push(
          content.items
            .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
            .join('')
            .trim(),
        )
      } finally {
        page.cleanup()
      }
    }
    return pages
  } finally {
    await task.destroy()
  }
}

export async function extractPdfPages(file: File): Promise<PdfPagesResult> {
  const pages = await extractPages(file)
  if (!pages.some((page) => page)) {
    throw new Error('未提取到文本，扫描版 PDF 需要先进行 OCR 识别')
  }
  return { pages, pageCount: pages.length }
}

export async function extractPdfText(file: File): Promise<PdfExtractionResult> {
  const { pages, pageCount } = await extractPdfPages(file)
  return { text: pages.join('\n\n').trim(), pageCount }
}
