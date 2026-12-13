import { useState } from 'react'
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
import { contentHash, type Passage } from '@core/retrieval'
import { useLearningData } from '@services/use-learning'

interface ExplainButtonProps {
  question: string
}

/** 诊断解释按钮：检索证据 → 发送前确认 → 生成带出处的解释（复用 RAG 缓存）。 */
export default function ExplainButton({ question }: ExplainButtonProps) {
  const data = useLearningData()
  const [preview, setPreview] = useState<{ service: string; evidence: Passage[] } | null>(null)
  const [result, setResult] = useState<GroundedAnswer | null>(null)
  const [fromCache, setFromCache] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const prepare = () => {
    setError('')
    setResult(null)
    const settings = readSettings()
    try {
      assertModelCallAllowed(settings)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      return
    }
    const evidence = buildEvidencePack(question, data.chunks, data.materials[0]?.courseId ?? '')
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
      const key = cacheKeyOf(question, preview.evidence, settings.defaultModel, settings.baseURL)
      const cached = await ragCacheRepository.get(key)
      if (cached) {
        setResult(cached.result as GroundedAnswer)
        setFromCache(true)
        setPreview(null)
        return
      }
      const answer = await answerFromEvidence(question, preview.evidence, settings)
      await ragCacheRepository.put({
        key,
        question,
        evidenceHash: contentHash(
          preview.evidence
            .map((p) => p.contentHash)
            .sort()
            .join('|'),
        ),
        model: settings.defaultModel,
        baseURL: settings.baseURL,
        promptVersion: PROMPT_VERSION,
        result: answer,
        evidence: preview.evidence.map((p) => ({
          id: p.id,
          pageNo: p.pageNo,
          materialId: p.materialId,
          text: p.text,
        })),
        createdAt: Date.now(),
      })
      setResult(answer)
      setFromCache(false)
      setPreview(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <span>
      <button className="secondary" onClick={prepare}>
        解释原因（RAG）
      </button>
      {preview && (
        <span className="panel">
          <p>
            服务：{preview.service} · 发送 {preview.evidence.length} 个证据片段 · 目的：错误解释
          </p>
          <p className="muted">可能产生模型费用（以服务商计费为准）。</p>
          <span className="button-row">
            <button disabled={busy} onClick={() => void generate()}>
              {busy ? '生成中…' : '确认发送'}
            </button>
            <button className="secondary" onClick={() => setPreview(null)}>
              取消
            </button>
          </span>
        </span>
      )}
      {error && <p role="alert">{error}</p>}
      {result && (
        <span className="notice">
          {fromCache && <span className="muted">缓存结果</span>}
          {result.insufficient && <p>证据不足。</p>}
          {result.statements.map((statement, index) => (
            <p key={index}>
              {statement.text}
              <span className="muted">
                {' '}
                出处：
                {statement.citations
                  .map((id) => {
                    const passage = preview?.evidence.find((p) => p.id === id)
                    return passage ? `第 ${passage.pageNo} 页` : id
                  })
                  .join('、')}
              </span>
            </p>
          ))}
        </span>
      )}
    </span>
  )
}
