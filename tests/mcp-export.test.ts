import 'fake-indexeddb/auto'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { db } from '../src/storage/db'
import { COURSE_ID, seedDatabase } from '../src/storage/seed'
import { buildMcpIndex, createMcpKnowledgePackage } from '../src/services/mcp-export'

const settings = {
  baseURL: 'https://chat.test/v1',
  defaultModel: 'chat',
  apiKey: 'private-chat-key',
  embeddingBaseURL: 'https://embed.test/v1',
  embeddingModel: 'embedding',
  embeddingApiKey: 'private-embedding-key',
  mode: 'semantic' as const,
}
const fetchMock = vi.fn()
beforeEach(async () => {
  await seedDatabase({ reset: true })
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

it('本地模式和缺少向量时拒绝导出，无额外 API 调用', async () => {
  await expect(createMcpKnowledgePackage({ ...settings, mode: 'local' })).rejects.toThrow(
    '语义增强',
  )
  await expect(createMcpKnowledgePackage(settings)).rejects.toThrow('向量化')
  expect(fetchMock).not.toHaveBeenCalled()
})

it('建立索引后可只读导出，复用缓存，快照不含密钥且学习数据不变', async () => {
  const before = await db.mastery.toArray()
  fetchMock.mockImplementation(async (_url, init) => {
    const body = JSON.parse(init.body)
    return {
      ok: true,
      json: async () => ({
        data: body.input.map((_: string, index: number) => ({ index, embedding: [1, 0] })),
      }),
    }
  })
  await buildMcpIndex(settings)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  const data = await createMcpKnowledgePackage(settings)
  expect(data.courseId).toBe(COURSE_ID)
  expect(data.vectors.length).toBe(data.passages.length)
  expect(data.embedding.dimension).toBe(2)
  expect(JSON.stringify(data)).not.toContain('private-')
  await buildMcpIndex(settings)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(await db.mastery.toArray()).toEqual(before)
  await db.embeddings.clear()
  await expect(createMcpKnowledgePackage(settings)).rejects.toThrow('向量化')
})

it('资料解析未完成、图谱引用失效时拒绝导出', async () => {
  const material = (await db.materials.toArray())[0]
  await db.materials.update(material.id, { status: 'parsing' })
  await expect(createMcpKnowledgePackage(settings)).rejects.toThrow('资料解析')
  await db.materials.update(material.id, { status: 'ready' })
  const node = (await db.nodes.toArray())[0]
  await db.nodes.update(node.id, { sourceChunkIds: ['deleted'] })
  await expect(createMcpKnowledgePackage(settings)).rejects.toThrow('图谱出处')
  expect(fetchMock).not.toHaveBeenCalled()
})
