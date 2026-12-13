import { textPages } from '@core/text'
import { strFromU8, unzipSync } from 'fflate'

export const MATERIAL_ACCEPT = '.pdf,.docx,.pptx,.txt,.md,.csv,.json,.html,.htm'
const MAX_FILE_SIZE = 50 * 1024 * 1024
const MAX_XML_SIZE = 20 * 1024 * 1024
const MAX_TEXT_SIZE = 2_000_000

export interface DocumentPages {
  pages: string[]
  pageCount: number
}

function parseXml(text: string): Document {
  const document = new DOMParser().parseFromString(text, 'application/xml')
  if (document.getElementsByTagName('parsererror').length || /<!DOCTYPE/i.test(text)) {
    throw new Error('文档 XML 已损坏或包含不支持的声明')
  }
  return document
}

function elements(root: Document | Element, name: string): Element[] {
  return Array.from(root.getElementsByTagNameNS('*', name))
}

function officePages(bytes: Uint8Array, extension: string): string[] {
  let total = 0
  let entries = 0
  const files = unzipSync(bytes, {
    filter: (file) => {
      if (++entries > 10000) throw new Error('文档内部文件过多，请拆分后导入')
      const needed =
        extension === 'docx'
          ? file.name === 'word/document.xml'
          : /^(ppt\/presentation.xml|ppt\/_rels\/presentation.xml.rels|ppt\/slides\/slide\d+\.xml)$/.test(
              file.name,
            )
      if (needed) {
        total += file.originalSize
        if (total > MAX_XML_SIZE) throw new Error('文档解压后的文本内容过大，请拆分后导入')
      }
      return needed
    },
  })
  const xml = (name: string) => {
    if (!files[name]) throw new Error('缺少文档内容，文件可能损坏、加密或格式不符')
    return parseXml(strFromU8(files[name]))
  }
  if (extension === 'docx') {
    const paragraphs = elements(xml('word/document.xml'), 'p').map((p) =>
      Array.from(p.getElementsByTagName('*'))
        .map((el) => {
          if (el.localName === 't') return el.textContent ?? ''
          if (el.localName === 'tab') return '\t'
          if (el.localName === 'br' || el.localName === 'cr') return '\n'
          return ''
        })
        .join(''),
    )
    return textPages(paragraphs.join('\n'))
  }
  // 按 presentation.xml 中的关系顺序读取，不能按 slide 文件名排序。
  const relationships = new Map(
    elements(xml('ppt/_rels/presentation.xml.rels'), 'Relationship')
      .filter((rel) => rel.getAttribute('TargetMode') !== 'External')
      .map((rel) => [rel.getAttribute('Id'), rel.getAttribute('Target')]),
  )
  const slides = elements(xml('ppt/presentation.xml'), 'sldId')
  if (slides.length > 2000) throw new Error('幻灯片过多，请拆分后导入')
  return slides.map((slide) => {
    const id =
      slide.getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'id',
      ) ?? slide.getAttributeNS('http://purl.oclc.org/ooxml/officeDocument/relationships', 'id')
    const target = relationships.get(id)
    if (!target) throw new Error('幻灯片引用缺失，文件可能损坏')
    const name = target.startsWith('/') ? target.slice(1) : 'ppt/' + target.replace(/^\.\//, '')
    if (!/^ppt\/slides\/slide\d+\.xml$/.test(name)) throw new Error('不支持的幻灯片引用路径')
    return elements(xml(name), 'p')
      .map((p) =>
        elements(p, 't')
          .map((t) => t.textContent ?? '')
          .join(''),
      )
      .join('\n')
      .trim()
  })
}

export async function extractDocumentPages(file: File): Promise<DocumentPages> {
  if (!file.size) throw new Error('资料文件为空')
  if (file.size > MAX_FILE_SIZE) throw new Error('单个资料文件不能超过 50 MB')
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (extension === 'doc' || extension === 'ppt') {
    throw new Error('旧版 DOC / PPT 请先另存为 DOCX / PPTX 或 PDF 后导入')
  }
  if (extension === 'pdf') {
    const { extractPdfPages } = await import('./pdf')
    return extractPdfPages(file)
  }
  let pages: string[]
  if (extension === 'docx' || extension === 'pptx') {
    try {
      pages = officePages(new Uint8Array(await file.arrayBuffer()), extension)
    } catch (error) {
      throw new Error(
        'Office 解析失败：' + (error instanceof Error ? error.message : '请检查文件是否损坏或加密'),
      )
    }
  } else if (['txt', 'md', 'csv', 'json', 'html', 'htm'].includes(extension)) {
    let text = await file.text()
    if (extension === 'html' || extension === 'htm') {
      const document = new DOMParser().parseFromString(text, 'text/html')
      document
        .querySelectorAll('script,style,noscript,iframe,object,template')
        .forEach((el) => el.remove())
      // 只提取文本，绝不把导入的 HTML 插入页面。
      document
        .querySelectorAll('p,div,br,li,tr,h1,h2,h3,h4,section')
        .forEach((el) => el.append('\n'))
      text = document.body.textContent ?? ''
    }
    pages = textPages(text)
  } else {
    throw new Error('暂不支持此格式，请使用 PDF、DOCX、PPTX、TXT、MD、CSV、JSON 或 HTML')
  }
  if (!pages.some((page) => page.trim()))
    throw new Error('未提取到文本。图片、扫描件及图片式幻灯片需先进行 OCR')
  if (pages.reduce((length, page) => length + page.length, 0) > MAX_TEXT_SIZE) {
    throw new Error('提取文本超过 200 万字符，请拆分后导入')
  }
  return { pages, pageCount: pages.length }
}
