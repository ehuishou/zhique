import { trackModelRequest } from '@llm/guard'
import {
  cosineSimilarity,
  reciprocalRankFusion,
  retrieve,
  type Passage,
  type RetrievalHit,
  type RetrieveScope,
} from '@core/retrieval'
import { embedTexts } from '@llm/embeddings'
import { readSettings, embeddingSettings, type LlmSettings } from '@llm/settings'
import { embeddingsRepository } from '@storage/repositories/embeddings'

export interface HybridSearchResult {
  hits: RetrievalHit[]
  /** 是否实际使用了向量检索结果。 */
  semanticUsed: boolean
  /** 语义检索不可用或未命中时，回退本地关键词检索的原因。 */
  degradedReason?: string
}

const EMBED_BATCH = 32

function scopedPassages(passages: readonly Passage[], scope?: RetrieveScope): Passage[] {
  return passages.filter(
    (passage) =>
      (!scope?.courseId || passage.courseId === scope.courseId) &&
      (!scope?.materialId || passage.materialId === scope.materialId),
  )
}

/** 同页重叠片段只保留融合后排名最高的一条。 */
function dedupeOverlap(hits: readonly RetrievalHit[]): RetrievalHit[] {
  const selected: RetrievalHit[] = []
  for (const hit of hits) {
    const overlapped = selected.some(
      (kept) =>
        kept.sourceChunkId === hit.sourceChunkId &&
        hit.startOffset < kept.endOffset &&
        hit.endOffset > kept.startOffset,
    )
    if (!overlapped) selected.push(hit)
  }
  return selected
}

/**
 * 混合检索：关键词检索始终可用；语义增强模式额外建立/复用片段向量，
 * 用余弦相似度取 Top-K，再与关键词结果做 RRF 融合。
 * 嵌入服务不可用、无 Key 或返回异常时自动回退到本地关键词检索。
 */
export async function hybridRetrieve(
  query: string,
  passages: readonly Passage[],
  limit = 6,
  scope?: RetrieveScope,
  settings: LlmSettings = readSettings(),
  signal?: AbortSignal,
): Promise<HybridSearchResult> {
  const lexical = retrieve(query, passages, limit, scope)
  if (settings.mode !== 'semantic') return { hits: lexical, semanticUsed: false }
  const scoped = scopedPassages(passages, scope)
  if (!scoped.length || !query.trim() || limit <= 0) return { hits: lexical, semanticUsed: false }
  const controller = new AbortController()
  const untrack = trackModelRequest(controller)
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort, { once: true })
  if (signal?.aborted) controller.abort()
  try {
    const config = embeddingSettings(settings)
    const model = config.defaultModel
    const fingerprint = JSON.stringify([config.baseURL, model])
    const options = { signal: controller.signal }
    if (!model) throw new Error('未配置嵌入模型')
    const queryVector = (await embedTexts(settings, [query], options))[0]
    if (!queryVector?.length) throw new Error('嵌入服务未返回查询向量')
    const ids = scoped.map((passage) => `${passage.id}@${fingerprint}`)
    const cached = await embeddingsRepository.getMany(ids)
    const missing = scoped.filter(
      (passage, index) =>
        cached[index]?.contentHash !== passage.contentHash ||
        cached[index]?.vector.length !== queryVector.length,
    )
    for (let start = 0; start < missing.length; start += EMBED_BATCH) {
      controller.signal.throwIfAborted()
      const batch = missing.slice(start, start + EMBED_BATCH)
      const vectors = await embedTexts(
        settings,
        batch.map((passage) => passage.text),
        options,
      )
      controller.signal.throwIfAborted()
      if (vectors.some((vector) => vector.length !== queryVector.length))
        throw new Error('嵌入向量维度与查询不一致')
      await embeddingsRepository.putMany(
        batch.map((passage, index) => ({
          id: `${passage.id}@${fingerprint}`,
          passageId: passage.id,
          model,
          contentHash: passage.contentHash,
          vector: vectors[index],
          createdAt: Date.now(),
        })),
      )
    }
    controller.signal.throwIfAborted()
    const records = await embeddingsRepository.getMany(ids)
    const semantic = scoped
      .map((passage, index) => {
        const record = records[index]
        if (!record || record.contentHash !== passage.contentHash) return null
        const score = cosineSimilarity(queryVector, record.vector)
        return score > 0 ? { ...passage, score } : null
      })
      .filter((hit): hit is RetrievalHit => hit !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(1, limit))
    if (!semantic.length)
      return {
        hits: lexical,
        semanticUsed: false,
        degradedReason: '语义检索无匹配，已回退本地关键词检索',
      }
    const fused = dedupeOverlap(reciprocalRankFusion<RetrievalHit>([lexical, semantic]))
    return { hits: fused.slice(0, Math.max(0, limit)), semanticUsed: true }
  } catch (cause) {
    return {
      hits: lexical,
      semanticUsed: false,
      degradedReason: `语义检索不可用，已回退本地关键词检索：${cause instanceof Error ? cause.message : String(cause)}`,
    }
  } finally {
    untrack()
    signal?.removeEventListener('abort', abort)
  }
}
