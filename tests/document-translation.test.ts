import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { extractDocumentPages } from '../src/ingest/document'
import { textPages } from '../src/core/text'
import {
  MAX_TRANSLATION_PARTS,
  translateDocument,
  translationParts,
  translationUnavailable,
} from '../src/llm/translation'

const file = (name: string, content: string | Uint8Array) =>
  ({
    name,
    size: typeof content === 'string' ? content.length : content.byteLength,
    arrayBuffer: async () =>
      typeof content === 'string' ? strToU8(content).buffer : content.slice().buffer,
    text: async () => (typeof content === 'string' ? content : ''),
  }) as File
const zip = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])))

describe('document ingestion', () => {
  it('extracts DOCX paragraphs, tabs and line breaks', async () => {
    const data = zip({
      'word/document.xml':
        '<w:document xmlns:w="urn:w"><w:body><w:p><w:r><w:t>Hello</w:t><w:tab/><w:t>world</w:t></w:r></w:p><w:p><w:r><w:t>Next</w:t></w:r></w:p></w:body></w:document>',
    })
    const result = await extractDocumentPages(file('notes.docx', data))
    expect(result.pages.join('\n')).toContain('Hello\tworld\nNext')
  })

  it('follows presentation relationships for PPTX slide order', async () => {
    const data = zip({
      'ppt/presentation.xml':
        '<p:presentation xmlns:p="urn:p" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId r:id="r1"/><p:sldId r:id="r2"/></p:sldIdLst></p:presentation>',
      'ppt/_rels/presentation.xml.rels':
        '<Relationships xmlns="urn:rel"><Relationship Id="r1" Target="slides/slide2.xml"/><Relationship Id="r2" Target="slides/slide1.xml"/></Relationships>',
      'ppt/slides/slide1.xml':
        '<p:sld xmlns:p="urn:p"><p:sp><p:txBody><a:p xmlns:a="urn:a"><a:r><a:t>Second</a:t></a:r></a:p></p:txBody></p:sp></p:sld>',
      'ppt/slides/slide2.xml':
        '<p:sld xmlns:p="urn:p"><p:sp><p:txBody><a:p xmlns:a="urn:a"><a:r><a:t>First</a:t></a:r></a:p></p:txBody></p:sp></p:sld>',
    })
    expect((await extractDocumentPages(file('slides.pptx', data))).pages).toEqual([
      'First',
      'Second',
    ])
  })

  it('rejects legacy Office, unsupported extensions, and empty text documents', async () => {
    await expect(extractDocumentPages(file('old.doc', 'binary'))).rejects.toThrow(
      '先另存为 DOCX / PPTX',
    )
    await expect(extractDocumentPages(file('x.exe', 'x'))).rejects.toThrow('暂不支持')
    await expect(extractDocumentPages(file('empty.txt', '  '))).rejects.toThrow('未提取到文本')
  })

  it('splits large text into bounded chunks without losing characters', () => {
    const text = '中'.repeat(7001)
    const pages = textPages(text, 3000)
    expect(pages.map((part) => part.length)).toEqual([3000, 3000, 1001])
    expect(pages.join('')).toBe(text)
    expect(translationParts(text)).toHaveLength(3)
  })

  it('enforces the translation call budget before any network call', async () => {
    const { vi } = await import('vitest')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(
      translateDocument({
        text: 'x'.repeat(3000 * (MAX_TRANSLATION_PARTS + 1)),
        language: 'English',
        settings: { baseURL: 'https://example.com', defaultModel: 'm', apiKey: 'key', mode: 'rag' },
      }),
    ).rejects.toThrow('拆分资料')
    expect(fetchMock).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('keeps translation unavailable until a model mode and key are configured', () => {
    expect(
      translationUnavailable({
        baseURL: 'https://example.com',
        defaultModel: 'm',
        apiKey: '',
        mode: 'local',
      }),
    ).toContain('本地模式')
    expect(
      translationUnavailable({
        baseURL: 'https://example.com',
        defaultModel: 'm',
        apiKey: 'key',
        mode: 'rag',
      }),
    ).toBe('')
  })
})
