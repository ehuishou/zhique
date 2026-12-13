import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cosineSimilarity,
  reciprocalRankFusion,
  splitPassages,
  type Passage,
} from '../src/core/retrieval'
import { embedTexts } from '../src/llm/embeddings'
import { hybridRetrieve } from '../src/services/semantic'
import { db } from '../src/storage/db'

const settings = {
  baseURL: 'https://example.test/v1',
  defaultModel: 'chat-model',
  embeddingModel: 'embed-model',
  embeddingBaseURL: 'https://embed.test/v1',
  embeddingApiKey: 'embed-key',
  apiKey: 'test-key',
  mode: 'semantic' as const,
}

const page = (id: string, materialId: string, pageNo: number, text: string) => ({
  id,
  materialId,
  pageNo,
  text,
})

const passages: Passage[] = splitPassages(
  [page('c1', 'm1', 1, '关系模型是数据库的核心'), page('c2', 'm1', 2, '范式化可以减少数据冗余')],
  'course-1',
)

const fetchMock = vi.fn()

function vectorResponse(vectors: number[][]) {
  return {
    ok: true,
    json: async () => ({ data: vectors.map((embedding, index) => ({ embedding, index })) }),
  }
}

beforeEach(async () => {
  vi.stubGlobal('fetch', fetchMock.mockReset())
  await Promise.all(db.tables.map((table) => table.clear()))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('余弦相似度', () => {
  it('相同向量为 1，正交为 0，零向量为 0', () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1)
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0)
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0)
  })
})

describe('RRF 融合', () => {
  it('两路都命中的结果排最前，并按最高分归一化', () => {
    const fused = reciprocalRankFusion([
      [{ id: 'a' }, { id: 'b' }],
      [{ id: 'b' }, { id: 'c' }],
    ])
    expect(fused.map((hit) => hit.id)).toEqual(['b', 'a', 'c'])
    expect(fused[0].score).toBe(1)
  })
})

describe('混合检索', () => {
  it('本地 / RAG 模式只走关键词检索，不发起请求', async () => {
    for (const mode of ['local', 'rag'] as const) {
      const result = await hybridRetrieve(
        '关系模型',
        passages,
        6,
        { courseId: 'course-1' },
        { ...settings, mode },
      )
      expect(result.semanticUsed).toBe(false)
      expect(result.hits.map((hit) => hit.sourceChunkId)).toEqual(['c1'])
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('语义模式融合语义命中的非关键词片段，并缓存向量', async () => {
    fetchMock.mockResolvedValueOnce(vectorResponse([[1, 0]])).mockResolvedValueOnce(
      vectorResponse([
        [1, 0],
        [0.9, 0.1],
      ]),
    )
    const result = await hybridRetrieve('关系模型', passages, 6, { courseId: 'course-1' }, settings)
    expect(result.semanticUsed).toBe(true)
    expect(result.hits.map((hit) => hit.sourceChunkId)).toContain('c2')
    expect(fetchMock).toHaveBeenCalledTimes(2)

    fetchMock.mockReset()
    fetchMock.mockResolvedValueOnce(vectorResponse([[1, 0]]))
    await hybridRetrieve('关系模型', passages, 6, { courseId: 'course-1' }, settings)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('嵌入服务不可用时回退关键词检索并说明原因', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const result = await hybridRetrieve('关系模型', passages, 6, { courseId: 'course-1' }, settings)
    expect(result.semanticUsed).toBe(false)
    expect(result.degradedReason).toContain('已回退')
    expect(result.hits.map((hit) => hit.sourceChunkId)).toEqual(['c1'])
  })

  it('缺少 API Key 时回退且不发起请求', async () => {
    const result = await hybridRetrieve(
      '关系模型',
      passages,
      6,
      { courseId: 'course-1' },
      {
        ...settings,
        embeddingApiKey: '',
      },
    )
    expect(result.degradedReason).toContain('API Key')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('embedTexts', () => {
  it('本地模式拒绝且不发起请求', async () => {
    await expect(embedTexts({ ...settings, mode: 'local' }, ['文本'])).rejects.toThrow('本地模式')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('拒绝数量不匹配或无效向量', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data: [] }) })
    await expect(embedTexts(settings, ['文本'])).rejects.toThrow('数量不匹配')

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: [{ embedding: ['x'], index: 0 }] }),
    })
    await expect(embedTexts(settings, ['文本'])).rejects.toThrow('无效向量')
  })

  it('按服务返回的 index 重排向量', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: [
          { embedding: [0, 1], index: 1 },
          { embedding: [1, 0], index: 0 },
        ],
      }),
    })
    expect(await embedTexts(settings, ['甲', '乙'])).toEqual([
      [1, 0],
      [0, 1],
    ])
  })
})
