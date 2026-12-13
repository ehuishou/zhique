import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { db } from '@storage/db'
import { readSettings } from '@llm/settings'
import { runGraphBuilder } from '@agents/graph-builder/run'
import { assertModelCallAllowed } from '@llm/guard'
import { buildLocalGraphDraft, saveGraphDraft, type GraphDraft } from '@services/learning'
import { useLearningData } from '@services/use-learning'
import { Skeleton } from '../ui'
import GraphView from './GraphView'
import CollapsibleSection from './CollapsibleSection'
import SearchPanel from './SearchPanel'
import AskPanel from './AskPanel'
import EdgeEditor from './EdgeEditor'
import { edgeLabel } from './edge-labels'
export default function GraphPage() {
  const [params] = useSearchParams()
  const deepFocus = params.get('focus') ?? ''
  const data = useLearningData(),
    [materialId, setMaterialId] = useState(''),
    [draft, setDraft] = useState<GraphDraft | null>(null),
    [method, setMethod] = useState<'local' | 'model'>('local'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [preview, setPreview] = useState<{ service: string; pages: number } | null>(null),
    [focusId, setFocusId] = useState(deepFocus)
  useEffect(() => {
    if (deepFocus) setFocusId(deepFocus)
  }, [deepFocus])
  async function build() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const selected = await db.chunks.where('materialId').equals(materialId).toArray()
      if (!selected.length) throw Error('所选资料没有可用文本')
      if (method === 'local') {
        setDraft(
          buildLocalGraphDraft(selected, data.materials.find((m) => m.id === materialId)?.courseId),
        )
      } else {
        const settings = readSettings()
        assertModelCallAllowed(settings)
        setPreview({ service: settings.baseURL, pages: selected.length })
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  async function confirmModel() {
    if (!preview) return
    setBusy(true)
    setError('')
    try {
      const settings = readSettings()
      const selected = await db.chunks.where('materialId').equals(materialId).toArray()
      const result = await runGraphBuilder({
        materialId,
        chunks: selected,
        courseId:
          data.materials.find((m) => m.id === materialId)?.courseId ?? 'course-db-principles',
        settings,
      })
      setDraft({
        ...result,
        method: 'deepseek-model',
        notices: ['模型生成内容未被独立验真。请检查每条出处及关系，确认后才保存。'],
      })
      setPreview(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  async function save() {
    if (!draft) return
    setBusy(true)
    try {
      await saveGraphDraft(draft)
      setDraft(null)
      setMessage('已保存图谱与来源练习卡；旧知识点、作答和计划未删除。')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const editNode = (id: string, field: 'name' | 'desc', value: string) =>
    setDraft((d) =>
      d ? { ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, [field]: value } : n)) } : d,
    )
  return (
    <section>
      <header className="page-head">
        <div>
          <h1>知识图谱</h1>
          <p className="page-intro">从资料里抽出的知识点与先修关系，核对后进入练习。</p>
        </div>
        <dl className="page-figures">
          <div>
            <dt>资料</dt>
            <dd>{data.materials.length}</dd>
          </div>
          <div>
            <dt>页</dt>
            <dd>{data.chunks.length}</dd>
          </div>
          <div>
            <dt>知识点</dt>
            <dd>{data.nodes.length}</dd>
          </div>
          <div>
            <dt>关系</dt>
            <dd>{data.edges.length}</dd>
          </div>
        </dl>
      </header>
      <CollapsibleSection title="构建图谱" summary="导入资料 · 提取知识点" defaultOpen>
        <div className="build-bar">
          {data.error && <p role="alert">{data.error}</p>}
          {data.loading && <Skeleton rows={2} />}
          <div className="field-grid">
            <label>
              选择已导入资料
              <select
                disabled={busy}
                value={materialId}
                onChange={(e) => {
                  setMaterialId(e.target.value)
                  setPreview(null)
                  setDraft(null)
                }}
              >
                <option value="">选择资料</option>
                {data.materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.filename}（{data.chunks.filter((c) => c.materialId === m.id).length} 页）
                  </option>
                ))}
              </select>
            </label>
            <label>
              构建方式
              <select
                disabled={busy}
                value={method}
                onChange={(e) => {
                  setMethod(e.target.value as 'local' | 'model')
                  setPreview(null)
                  setDraft(null)
                }}
              >
                <option value="local">本地提取（不上传）</option>
                <option value="model">模型抽取（上传所选文本）</option>
              </select>
            </label>
          </div>
          <div className="build-actions">
            <button disabled={busy || !materialId} onClick={() => void build()}>
              {busy ? '处理中…' : '生成图谱草稿'}
            </button>
            <Link to="/materials">导入/管理资料 →</Link>
          </div>
        </div>
        {method === 'model' && <p className="notice">文本将发送至模型服务，结果须人工审核。</p>}
      </CollapsibleSection>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {preview && (
        <div className="panel">
          <h2>发送前确认</h2>
          <p>服务：{preview.service}</p>
          <p>内容：所选资料的 {preview.pages} 页文本</p>
          <p>目的：抽取知识点与关系</p>
          <p className="muted">可能产生模型费用（以服务商计费为准）。</p>
          <div className="button-row">
            <button disabled={busy} onClick={() => void confirmModel()}>
              确认发送
            </button>
            <button className="secondary" onClick={() => setPreview(null)}>
              取消
            </button>
          </div>
        </div>
      )}
      {draft && (
        <div className="panel">
          <h2>待审核草稿（{draft.nodes.length} 个知识点）</h2>
          {draft.notices.map((n) => (
            <p className="notice" key={n}>
              {n}
            </p>
          ))}
          <p>确认保存前，可编辑知识点；删除不合适的行。</p>
          {draft.nodes.map((n, i) => (
            <article className="draft-item" key={n.id}>
              <label>
                知识点
                <input value={n.name} onChange={(e) => editNode(n.id, 'name', e.target.value)} />
              </label>
              <label>
                知识内容
                <textarea value={n.desc} onChange={(e) => editNode(n.id, 'desc', e.target.value)} />
              </label>
              <details>
                <summary>出处：{data.source(n.sourceChunkIds)}</summary>
                {n.sourceChunkIds.map((id) => (
                  <p key={id}>{data.chunks.find((c) => c.id === id)?.text}</p>
                ))}
              </details>
              <button
                className="secondary"
                onClick={() =>
                  setDraft({
                    ...draft,
                    nodes: draft.nodes.filter((x) => x.id !== n.id),
                    edges: draft.edges.filter((e) => e.src !== n.id && e.dst !== n.id),
                  })
                }
              >
                删除此知识点
              </button>
              {i === 0 && <p>共 {draft.edges.length} 条候选关系（先修关系会检查循环）。</p>}
            </article>
          ))}
          {draft.edges.map((e) => (
            <p key={e.id}>
              {draft.nodes.find((n) => n.id === e.src)?.name} →{' '}
              {draft.nodes.find((n) => n.id === e.dst)?.name}（{edgeLabel(e.type)}）
            </p>
          ))}
          <EdgeEditor draft={draft} onChange={setDraft} />
          <button disabled={busy || !draft.nodes.length} onClick={() => void save()}>
            确认并保存
          </button>{' '}
          <button onClick={() => setDraft(null)}>放弃草稿</button>
        </div>
      )}
      {data.nodes.length > 0 && (
        <>
          <CollapsibleSection
            title="知识关系图"
            summary={`${data.nodes.length} 个知识点 · ${data.edges.length} 条关系`}
            defaultOpen
          >
            <GraphView
              nodes={data.nodes}
              edges={data.edges}
              focusId={focusId}
              onFocus={setFocusId}
            />
          </CollapsibleSection>
          <CollapsibleSection title="关系列表" summary={`${data.edges.length} 条`}>
            {data.edges.length > 0 ? (
              <ul className="edge-list">
                {data.edges.map((e) => (
                  <li key={e.id}>
                    <span>
                      {data.nodes.find((n) => n.id === e.src)?.name} →{' '}
                      {data.nodes.find((n) => n.id === e.dst)?.name}
                    </span>
                    <span className="badge">{edgeLabel(e.type)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">尚未有确认关系。系统不会根据资料页顺序臆测先修关系。</p>
            )}
          </CollapsibleSection>
        </>
      )}
      <CollapsibleSection title="已保存知识点" summary={`${data.nodes.length} 个`}>
        {data.nodes.length > 0 ? (
          <ul className="knowledge-index">
            {data.nodes.map((n) => (
              <li key={n.id}>
                <h3>{n.name}</h3>
                <p>{n.desc}</p>
                <details>
                  <summary>出处：{data.source(n.sourceChunkIds)}</summary>
                  {n.sourceChunkIds.map((id) => (
                    <p key={id}>{data.chunks.find((c) => c.id === id)?.text}</p>
                  ))}
                </details>
              </li>
            ))}
          </ul>
        ) : (
          !data.loading && (
            <p>
              暂无图谱。先<Link to="/materials">导入资料</Link>。
            </p>
          )
        )}
      </CollapsibleSection>
      <CollapsibleSection title="资料检索" summary="查找原文与出处">
        <SearchPanel
          chunks={data.chunks}
          materials={data.materials}
          onSelect={(hit) => {
            const node = data.nodes.find((n) => n.sourceChunkIds.includes(hit.sourceChunkId))
            if (node) setFocusId(node.id)
          }}
        />
      </CollapsibleSection>
      <CollapsibleSection title="资料问答" summary="基于证据回答问题">
        <AskPanel />
      </CollapsibleSection>
    </section>
  )
}
