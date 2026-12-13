import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  getDocument: vi.fn(),
  destroy: vi.fn(),
  cleanup: vi.fn(),
  getTextContent: vi.fn(),
}))
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: mocks.getDocument }))
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: '/worker.mjs' }))
import { extractPdfText } from '../src/ingest/pdf'
const file = { size: 10, arrayBuffer: async () => new ArrayBuffer(10) } as File
beforeEach(() => {
  vi.clearAllMocks()
  mocks.getTextContent.mockResolvedValue({
    items: [
      { str: 'hello', hasEOL: true },
      { str: 'world', hasEOL: false },
    ],
  })
  mocks.getDocument.mockReturnValue({
    promise: Promise.resolve({
      numPages: 1,
      getPage: async () => ({ cleanup: mocks.cleanup, getTextContent: mocks.getTextContent }),
    }),
    destroy: mocks.destroy,
  })
})
describe('PDF 提取', () => {
  it('提取文本并释放页面和 Worker', async () => {
    expect(await extractPdfText(file)).toEqual({ text: 'hello\nworld', pageCount: 1 })
    expect(mocks.cleanup).toHaveBeenCalledOnce()
    expect(mocks.destroy).toHaveBeenCalledOnce()
  })
  it('加载失败仍释放 Worker', async () => {
    mocks.getDocument.mockReturnValue({
      promise: Promise.reject(new Error('invalid PDF')),
      destroy: mocks.destroy,
    })
    await expect(extractPdfText(file)).rejects.toThrow('invalid PDF')
    expect(mocks.destroy).toHaveBeenCalledOnce()
  })
  it('扫描件给出提示而不是保存空文本', async () => {
    mocks.getTextContent.mockResolvedValue({ items: [] })
    await expect(extractPdfText(file)).rejects.toThrow('OCR')
    expect(mocks.destroy).toHaveBeenCalledOnce()
  })
  it('文本提取失败仍清理页面', async () => {
    mocks.getTextContent.mockRejectedValue(new Error('parse error'))
    await expect(extractPdfText(file)).rejects.toThrow('parse error')
    expect(mocks.cleanup).toHaveBeenCalledOnce()
    expect(mocks.destroy).toHaveBeenCalledOnce()
  })
  it.each([0, 51 * 1024 * 1024])('拒绝无效文件大小 %s', async (size) => {
    await expect(extractPdfText({ ...file, size })).rejects.toThrow()
    expect(mocks.getDocument).not.toHaveBeenCalled()
  })
})
