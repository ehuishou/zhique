import { db } from '@storage/db'
import { COURSE_ID, DEMO_USER_ID } from '@storage/seed'
import { splitPassages } from '@core/retrieval'
import { readSettings, embeddingSettings } from '@llm/settings'
import { embedTexts } from '@llm/embeddings'
import { trackModelRequest } from '@llm/guard'
import type { LlmSettings } from '@llm/settings'

async function readSnapshot() {
  return db.transaction(
    'r',
    [db.materials, db.chunks, db.nodes, db.edges, db.mastery, db.embeddings],
    async () => {
      const materials = await db.materials.where('courseId').equals(COURSE_ID).toArray()
      if (!materials.length || materials.some((m) => m.status !== 'ready'))
        throw new Error('请先完成当前课程的全部资料解析')
      const materialIds = new Set(materials.map((m) => m.id))
      const chunks = (await db.chunks.toArray()).filter((c) => materialIds.has(c.materialId))
      if (materials.some((m) => !chunks.some((c) => c.materialId === m.id && c.text.trim())))
        throw new Error('存在没有有效原文的资料，无法导出')
      const nodes = await db.nodes.where('courseId').equals(COURSE_ID).toArray()
      const edges = await db.edges.where('courseId').equals(COURSE_ID).toArray()
      const nodeIds = new Set(nodes.map((n) => n.id))
      const chunkIds = new Set(chunks.map((c) => c.id))
      if (
        nodes.some((n) => n.sourceChunkIds.some((id) => !chunkIds.has(id))) ||
        edges.some((e) => !nodeIds.has(e.src) || !nodeIds.has(e.dst))
      )
        throw new Error('图谱出处或关系已失效，请重新构建图谱')
      const mastery = (await db.mastery.where('userId').equals(DEMO_USER_ID).toArray()).filter(
        (m) => nodeIds.has(m.nodeId),
      )
      const embeddings = await db.embeddings.toArray()
      return { materials, chunks, nodes, edges, mastery, embeddings }
    },
  )
}

/** 仅显式点击时调用嵌入服务；不调用聊天模型。 */
export async function buildMcpIndex(settings: LlmSettings = readSettings()): Promise<void> {
  const config = embeddingSettings(settings)
  const snapshot = await readSnapshot()
  const passages = splitPassages(snapshot.chunks, COURSE_ID)
  if (!passages.length) throw new Error('尚无可向量化的原文')
  const fingerprint = JSON.stringify([config.baseURL, config.defaultModel])
  const cached = new Map(snapshot.embeddings.map((e) => [e.id, e]))
  const dimensions = new Set(
    snapshot.embeddings
      .filter((e) =>
        passages.some((p) => e.id === `${p.id}@${fingerprint}` && p.contentHash === e.contentHash),
      )
      .map((e) => e.vector.length),
  )
  const missing = passages.filter((p) => {
    const e = cached.get(`${p.id}@${fingerprint}`)
    return (
      dimensions.size !== 1 ||
      !e ||
      e.contentHash !== p.contentHash ||
      !e.vector.length ||
      e.vector.some((n) => !Number.isFinite(n)) ||
      !e.vector.some((n) => n !== 0)
    )
  })
  const controller = new AbortController()
  const untrack = trackModelRequest(controller)
  try {
    for (let start = 0; start < missing.length; start += 32) {
      controller.signal.throwIfAborted()
      const batch = missing.slice(start, start + 32)
      const vectors = await embedTexts(
        settings,
        batch.map((p) => p.text),
        { signal: controller.signal },
      )
      controller.signal.throwIfAborted()
      await db.embeddings.bulkPut(
        batch.map((p, i) => ({
          id: `${p.id}@${fingerprint}`,
          passageId: p.id,
          contentHash: p.contentHash,
          model: config.defaultModel,
          vector: vectors[i],
          createdAt: Date.now(),
        })),
      )
    }
    await createMcpKnowledgePackage(settings)
  } finally {
    untrack()
  }
}

/** 一致性只读事务，校验现有索引；导出本身不发起 API 请求。 */
export async function createMcpKnowledgePackage(settings: LlmSettings = readSettings()) {
  const config = embeddingSettings(settings)
  const { materials, chunks, nodes, edges, mastery, embeddings } = await readSnapshot()
  const passages = splitPassages(chunks, COURSE_ID)
  const fingerprint = JSON.stringify([config.baseURL, config.defaultModel])
  const cached = new Map(embeddings.map((e) => [e.id, e]))
  const indexed = passages.map((p) => cached.get(`${p.id}@${fingerprint}`))
  if (
    !passages.length ||
    indexed.some(
      (e, i) =>
        !e ||
        e.passageId !== passages[i].id ||
        e.model !== config.defaultModel ||
        e.contentHash !== passages[i].contentHash,
    )
  )
    throw new Error('知识资料未全部完成向量化，请点击“建立完整向量索引”后重试')
  const dimension = indexed[0]!.vector.length
  if (
    !dimension ||
    indexed.some(
      (e) =>
        e!.vector.length !== dimension ||
        e!.vector.some((n) => !Number.isFinite(n)) ||
        !e!.vector.some((n) => n !== 0),
    )
  )
    throw new Error('向量无效或维度不一致，请重新建立索引')
  return {
    format: 'knowledgeloop-mcp-knowledge' as const,
    version: 1 as const,
    createdAt: new Date().toISOString(),
    courseId: COURSE_ID,
    userId: DEMO_USER_ID,
    embedding: { baseURL: config.baseURL, model: config.defaultModel, dimension },
    materials,
    chunks,
    nodes,
    edges,
    mastery,
    passages,
    vectors: passages.map((p, i) => ({
      passageId: p.id,
      contentHash: p.contentHash,
      vector: indexed[i]!.vector,
    })),
  }
}

export async function exportMcpKnowledgePackage(): Promise<void> {
  const payload = await createMcpKnowledgePackage()
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
  )
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `knowledge-loop-${payload.courseId}-mcp.json`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
