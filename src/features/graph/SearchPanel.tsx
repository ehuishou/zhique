import { useEffect, useRef, useState } from 'react'
import { splitPassages, type RetrievalHit } from '@core/retrieval'
import { readSettings } from '@llm/settings'
import { hybridRetrieve } from '@services/semantic'
import type { Chunk, Material } from '@storage/types'

interface SearchPanelProps {
  chunks: readonly Chunk[]
  materials: readonly Material[]
  onSelect?: (hit: RetrievalHit) => void
}

/**
 * 资料检索：默认 BM25 关键词检索，无需任何模型服务；
 * 语义增强模式下用向量检索与关键词结果融合，服务不可用时自动回退。
 */
export default function SearchPanel({ chunks, materials, onSelect }: SearchPanelProps) {
  const requestRef = useRef<AbortController | null>(null)
  useEffect(() => () => requestRef.current?.abort(), [])
  const [query, setQuery] = useState('')
  const [materialId, setMaterialId] = useState('')
  const [hits, setHits] = useState<RetrievalHit[]>([])
  const [searched, setSearched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [semanticUsed, setSemanticUsed] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [confirmed, setConfirmed] = useState(false)

  const run = async () => {
    if (requestRef.current) return
    const controller = new AbortController()
    requestRef.current = controller
    setBusy(true)
    setConfirming(false)
    setNotice('')
    try {
      const passages = splitPassages(chunks, materials[0]?.courseId ?? '')
      const result = await hybridRetrieve(
        query,
        passages,
        6,
        {
          materialId: materialId || undefined,
          courseId: materials[0]?.courseId || undefined,
        },
        readSettings(),
        controller.signal,
      )
      if (controller.signal.aborted) return
      setHits(result.hits)
      setSemanticUsed(result.semanticUsed)
      setNotice(result.degradedReason ?? '')
      setSearched(true)
    } finally {
      requestRef.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const search = () => {
    if (!query.trim() || requestRef.current) return
    if (readSettings().mode === 'semantic' && !confirmed) {
      setConfirming(true)
      return
    }
    void run()
  }

  return (
    <div className="panel">
      <h2>资料检索</h2>
      <div className="search-row">
        <label>
          关键词
          <input
            disabled={busy}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && query.trim()) search()
            }}
          />
        </label>
        <label>
          资料范围
          <select
            disabled={busy}
            value={materialId}
            onChange={(event) => setMaterialId(event.target.value)}
          >
            <option value="">全部资料</option>
            {materials.map((material) => (
              <option key={material.id} value={material.id}>
                {material.filename}
              </option>
            ))}
          </select>
        </label>
        <button disabled={!query.trim() || busy} onClick={search}>
          {busy ? '检索中…' : '检索'}
        </button>
      </div>
      {confirming && (
        <div className="panel">
          <p>
            语义增强会把当前资料片段发送到你配置的模型服务建立向量索引，可能产生费用；
            服务不可用时会自动回退本地关键词检索。
          </p>
          <div className="button-row">
            <button
              disabled={busy}
              onClick={() => {
                setConfirmed(true)
                void run()
              }}
            >
              确认并检索
            </button>
            <button className="secondary" onClick={() => setConfirming(false)}>
              取消
            </button>
          </div>
        </div>
      )}
      {semanticUsed && <p className="muted">语义增强：向量检索与关键词结果已融合。</p>}
      {notice && <p className="muted">{notice}</p>}
      {searched && !hits.length && <p className="muted">无匹配内容。</p>}
      {hits.map((hit) => (
        <article className="panel" key={hit.id}>
          <p className="muted">
            {materials.find((material) => material.id === hit.materialId)?.filename ??
              hit.materialId}
            {' · '}第 {hit.pageNo} 页 · 相关度 {hit.score.toFixed(2)}
          </p>
          <p>{hit.text}</p>
          <details>
            <summary>原始页文本</summary>
            <p className="muted">
              {chunks.find((chunk) => chunk.id === hit.sourceChunkId)?.text ?? '原始页不可用'}
            </p>
          </details>
          {onSelect && (
            <div className="button-row">
              <button className="secondary" onClick={() => onSelect(hit)}>
                在图谱中定位
              </button>
            </div>
          )}
        </article>
      ))}
    </div>
  )
}
