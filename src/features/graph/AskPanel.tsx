import { useState } from 'react'
import { contentHash, type Passage } from '@core/retrieval'
import { readSettings } from '@llm/settings'
import { assertModelCallAllowed } from '@llm/guard'
import {
  answerFromEvidence,
  buildEvidencePack,
  cacheKeyOf,
  PROMPT_VERSION,
  type GroundedAnswer,
} from '@services/rag'
import { ragCacheRepository } from '@storage/repositories/rag-cache'
import type { RagCacheRecord } from '@storage/types'
import { useLearningData } from '@services/use-learning'

export default function AskPanel() {
  const data = useLearningData()
  const [question, setQuestion] = useState('')
  const [evidence, setEvidence] = useState<Passage[]>([])
  const [answer, setAnswer] = useState<GroundedAnswer | null>(null)
  const [fromCache, setFromCache] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [history, setHistory] = useState<RagCacheRecord[]>([])
  const [preview, setPreview] = useState<{ service: string; pages: number } | null>(null)

  const searchEvidence = () => {
    setError('')
    setAnswer(null)
    const pack = buildEvidencePack(question, data.chunks, data.materials[0]?.courseId ?? '')
    if (!pack.length) {
      setEvidence([])
      setError('证据不足：未检索到相关资料，请先导入资料或换个问题。')
      return
    }
    setEvidence(pack)
  }

  const prepareGenerate = () => {
    const settings = readSettings()
    try {
      assertModelCallAllowed(settings)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      return
    }
    setPreview({ service: settings.baseURL, pages: evidence.length })
  }

  const generate = async () => {
    setPreview(null)
    setBusy(true)
    setError('')
    try {
      const settings = readSettings()
      assertModelCallAllowed(settings)
      const key = cacheKeyOf(question, evidence, settings.defaultModel, settings.baseURL)
      const cached = await ragCacheRepository.get(key)
      if (cached) {
        setAnswer(cached.result as GroundedAnswer)
        setFromCache(true)
        return
      }
      const result = await answerFromEvidence(question, evidence, settings)
      await ragCacheRepository.put({
        key,
        question,
        evidenceHash: contentHash(
          evidence
            .map((p) => p.contentHash)
            .sort()
            .join('|'),
        ),
        model: settings.defaultModel,
        baseURL: settings.baseURL,
        promptVersion: PROMPT_VERSION,
        result,
        evidence: evidence.map((p) => ({
          id: p.id,
          pageNo: p.pageNo,
          materialId: p.materialId,
          text: p.text,
        })),
        createdAt: Date.now(),
      })
      setAnswer(result)
      setFromCache(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  const loadHistory = async () => {
    setHistory(await ragCacheRepository.recent(10))
  }

  return (
    <div className="panel">
      <h2>资料问答（RAG 标准模式）</h2>
      <label>
        问题
        <textarea
          disabled={busy}
          value={question}
          onChange={(event) => {
            setQuestion(event.target.value)
            setEvidence([])
            setAnswer(null)
            setPreview(null)
          }}
          placeholder="例如：B+树和 B 树有什么区别？"
        />
      </label>
      <div className="button-row">
        <button className="secondary" disabled={busy || !question.trim()} onClick={searchEvidence}>
          检索证据
        </button>
        {evidence.length > 0 && (
          <button disabled={busy} onClick={prepareGenerate}>
            生成解释
          </button>
        )}
        <button className="secondary" onClick={() => void loadHistory()}>
          历史结果
        </button>
      </div>
      {evidence.length > 0 && (
        <div>
          <p className="muted">证据包：{evidence.length} 个片段（生成前请确认将发送的内容）</p>
          {evidence.map((passage) => (
            <details key={passage.id}>
              <summary>
                {data.materials.find((m) => m.id === passage.materialId)?.filename ??
                  passage.materialId}{' '}
                · 第 {passage.pageNo} 页
              </summary>
              <p className="muted">{passage.text}</p>
            </details>
          ))}
        </div>
      )}
      {preview && (
        <div className="panel">
          <h2>发送前确认</h2>
          <p>服务：{preview.service}</p>
          <p>内容：{preview.pages} 个证据片段与问题</p>
          <p>目的：生成带出处的解释</p>
          <p className="muted">可能产生模型费用（以服务商计费为准）。</p>
          <div className="button-row">
            <button disabled={busy} onClick={() => void generate()}>
              确认发送
            </button>
            <button className="secondary" onClick={() => setPreview(null)}>
              取消
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {busy && <p role="status">正在生成…</p>}
      {answer && (
        <div className="notice">
          {fromCache && <p className="muted">缓存结果（未重新请求模型）</p>}
          {answer.insufficient && <p>证据不足：模型认为现有资料无法充分回答。</p>}
          {answer.statements.map((statement, index) => (
            <p key={index}>
              {statement.text}
              <span className="muted">
                {' '}
                出处：
                {statement.citations
                  .map((id) => {
                    const passage = evidence.find((p) => p.id === id)
                    return passage ? `第 ${passage.pageNo} 页` : id
                  })
                  .join('、')}
              </span>
            </p>
          ))}
        </div>
      )}
      {history.length > 0 && (
        <div>
          <h3>历史结果（关闭 RAG 后仍可查看）</h3>
          {history.map((record) => (
            <details key={record.key}>
              <summary>
                {record.question} · {new Date(record.createdAt).toLocaleString('zh-CN')}
              </summary>
              <div>
                {(record.result as GroundedAnswer).statements?.map((statement, index) => (
                  <p key={index}>{statement.text}</p>
                ))}
                {record.evidence.map((passage) => (
                  <p className="muted" key={passage.id}>
                    第 {passage.pageNo} 页：{passage.text}
                  </p>
                ))}
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  )
}
