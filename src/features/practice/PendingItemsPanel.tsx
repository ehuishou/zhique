import { useState } from 'react'
import { readSettings } from '@llm/settings'
import { assertModelCallAllowed } from '@llm/guard'
import { runQuizzer } from '@agents/quizzer/run'
import { buildEvidencePack } from '@services/rag'
import { db } from '@storage/db'
import { useLearningData } from '@services/use-learning'
import type { Passage } from '@core/retrieval'

/** RAG 出题：检索证据 → 发送前确认 → 生成待审核题目；通过后进入正式题库，拒绝则保留拒绝原因。 */
export default function PendingItemsPanel() {
  const data = useLearningData()
  const pending = data.items.filter((item) => item.verified === 'pending')
  const [nodeId, setNodeId] = useState('')
  const [preview, setPreview] = useState<{ service: string; evidence: Passage[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const prepare = () => {
    if (!nodeId) return
    setError('')
    setMessage('')
    const settings = readSettings()
    try {
      assertModelCallAllowed(settings)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      return
    }
    const node = data.nodes.find((n) => n.id === nodeId)
    const evidence = buildEvidencePack(
      node?.name ?? '',
      data.chunks,
      data.materials[0]?.courseId ?? '',
    )
    if (!evidence.length) {
      setError('证据不足：未检索到相关资料')
      return
    }
    setPreview({ service: settings.baseURL, evidence })
  }

  const generate = async () => {
    if (!preview) return
    setBusy(true)
    setError('')
    try {
      const settings = readSettings()
      const node = data.nodes.find((n) => n.id === nodeId)
      const result = await runQuizzer({
        nodeId,
        nodeName: node?.name ?? '',
        courseId: data.materials[0]?.courseId ?? 'course-db-principles',
        evidence: preview.evidence,
        count: 3,
        settings,
      })
      await db.items.bulkPut(result.questions)
      setMessage(`已生成 ${result.questions.length} 道待审核题，请逐条审核`)
      setPreview(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  const approve = async (id: string) => {
    const item = await db.items.get(id)
    if (item) await db.items.put({ ...item, verified: 'verified' })
  }
  const reject = async (id: string) => {
    const item = await db.items.get(id)
    if (item) await db.items.put({ ...item, verified: 'rejected', rejectReason: '人工审核拒绝' })
  }

  return (
    <div className="panel">
      <h2>待审核题目（RAG 生成）</h2>
      <label>
        知识点
        <select
          disabled={busy}
          value={nodeId}
          onChange={(event) => {
            setNodeId(event.target.value)
            setPreview(null)
          }}
        >
          <option value="">选择知识点</option>
          {data.nodes.map((node) => (
            <option key={node.id} value={node.id}>
              {node.name}
            </option>
          ))}
        </select>
      </label>
      <button disabled={!nodeId || busy} onClick={prepare}>
        生成待审核题
      </button>
      {preview && (
        <div className="panel">
          <p>
            服务：{preview.service} · 发送 {preview.evidence.length} 个证据片段 · 目的：生成待审核题
          </p>
          <p className="muted">可能产生模型费用（以服务商计费为准）。</p>
          <div className="button-row">
            <button disabled={busy} onClick={() => void generate()}>
              {busy ? '生成中…' : '确认发送'}
            </button>
            <button className="secondary" onClick={() => setPreview(null)}>
              取消
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {pending.map((item) => (
        <article className="panel" key={item.id}>
          <h3>{item.stem}</h3>
          {item.options?.length > 0 && (
            <ul>
              {item.options.map((option, index) => (
                <li key={index}>{option}</li>
              ))}
            </ul>
          )}
          <p className="muted">答案：{item.answer}</p>
          {item.rubric && <p className="muted">评分依据：{item.rubric}</p>}
          <p className="muted">出处：{data.source(item.sourceChunkIds)}</p>
          <div className="button-row">
            <button onClick={() => void approve(item.id)}>通过</button>
            <button className="secondary" onClick={() => void reject(item.id)}>
              拒绝
            </button>
          </div>
        </article>
      ))}
      {!pending.length && <p className="muted">暂无待审核题目。</p>}
    </div>
  )
}
