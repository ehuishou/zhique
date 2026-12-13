import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { uuid } from '@core/utils'
import { db } from '@storage/db'
import { COURSE_ID } from '@storage/seed'
import type { Material } from '@storage/types'
import { MATERIAL_ACCEPT, extractDocumentPages } from '../../ingest/document'
import { TranslationPanel } from './TranslationPanel'

export default function MaterialsPage() {
  const [materials, setMaterials] = useState<Material[]>([])
  const [textsByMaterial, setTextsByMaterial] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const inFlight = useRef(false)
  useEffect(() => {
    let active = true
    Promise.all([db.materials.toArray(), db.chunks.toArray()])
      .then(([items, chunks]) => {
        if (!active) return
        setMaterials(items.sort((a, b) => b.uploadedAt - a.uploadedAt))
        const grouped: Record<string, string[]> = {}
        for (const chunk of chunks.sort((a, b) => a.pageNo - b.pageNo)) {
          const list = grouped[chunk.materialId] ?? []
          list.push(chunk.text)
          grouped[chunk.materialId] = list
        }
        const texts: Record<string, string> = {}
        for (const [materialId, pages] of Object.entries(grouped)) {
          texts[materialId] = pages.join('\n\n')
        }
        setTextsByMaterial(texts)
      })
      .catch(() => {
        if (active) setError('无法读取本地资料，请检查浏览器的站点存储权限')
      })
    return () => {
      active = false
    }
  }, [])
  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const { pages, pageCount } = await extractDocumentPages(file)
      const material: Material = {
        id: uuid(),
        courseId: COURSE_ID,
        kind: /\.(pdf|pptx)$/i.test(file.name) ? 'slides' : 'notes',
        filename: file.name,
        pages: pageCount,
        status: 'ready',
        uploadedAt: Date.now(),
      }
      const chunks = pages.map((text, index) => ({
        id: uuid(),
        materialId: material.id,
        pageNo: index + 1,
        text,
        tokenCount: Math.ceil(text.length / 2),
      }))
      await db.transaction('rw', db.materials, db.chunks, async () => {
        await db.materials.add(material)
        await db.chunks.bulkPut(chunks)
      })
      setMaterials((items) => [material, ...items])
      setTextsByMaterial((texts) => ({ ...texts, [material.id]: pages.join('\n\n') }))
      setMessage('已导入 ' + file.name + '，提取 ' + pageCount + ' 页文本')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '资料导入失败，请检查文件及浏览器存储权限')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  return (
    <section>
      <h1>学习资料</h1>
      <p className="page-intro">导入 PDF、Word、PowerPoint 或文本资料，解析和保存均在本机完成。</p>
      <div className="panel">
        <h2>导入学习资料</h2>
        <p className="muted">
          支持 PDF、DOCX、PPTX、TXT、MD、CSV、JSON、HTML，单个文件不超过 50 MB。旧版 DOC / PPT
          请先转换格式；扫描件和图片内容需先 OCR。文本文件请使用 UTF-8 编码。导入时不调用模型。
        </p>
        <label className="file-label" htmlFor="material-file">
          选择课程资料
        </label>
        <input
          id="material-file"
          type="file"
          accept={MATERIAL_ACCEPT}
          disabled={busy}
          onChange={importFile}
        />
        {busy && <p role="status">正在提取文本并保存，请稍候…</p>}
        {message && (
          <p role="status" className="notice success">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
      </div>
      <p className="field-hint">
        PDF 保留页码，PPTX 每张幻灯片为一页；Word
        和文本按段落划分逻辑页，用于学习引用，不对应原文件的排版页码。
      </p>
      <div className="section-heading">
        <h2>已导入资料</h2>
        <span className="badge">{materials.length} 份</span>
      </div>
      {!materials.length && (
        <div className="empty-state">还没有课程资料。导入第一份资料，从这里开始。</div>
      )}
      <div className="material-list">
        {materials.map((item) => (
          <article className="panel" key={item.id}>
            <h3>{item.filename}</h3>
            <p className="muted">
              {item.pages} 页 · {new Date(item.uploadedAt).toLocaleString('zh-CN')}
            </p>
            <details>
              <summary>查看提取文本</summary>
              <pre className="extracted-text">
                {textsByMaterial[item.id] || '此资料没有保存文本，请重新导入。'}
              </pre>
            </details>
            <TranslationPanel
              text={textsByMaterial[item.id] ?? ''}
              filename={item.filename}
              materialId={item.id}
            />
          </article>
        ))}
      </div>
    </section>
  )
}
