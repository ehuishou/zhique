import { roundPlanMinutes } from '@core/policy'
import 'fake-indexeddb/auto'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { chatCompletion } from '../src/llm/provider'
import { embedTexts } from '../src/llm/embeddings'
import { writeSettings } from '../src/llm/settings'
import { hybridRetrieve } from '../src/services/semantic'
import { splitPassages } from '../src/core/retrieval'
import { buildEvidencePack, cacheKeyOf } from '../src/services/rag'
import { db } from '../src/storage/db'
import { exportSnapshot, importSnapshot } from '../src/storage/snapshot'
const config = {
  baseURL: 'https://chat.test/v1',
  defaultModel: 'chat',
  apiKey: 'chat-key',
  mode: 'semantic' as const,
  embeddingBaseURL: 'https://embed.test/v1',
  embeddingModel: 'embed',
  embeddingApiKey: 'embed-key',
}
const messages = [{ role: 'user' as const, content: 'hello' }]
const chunks = [{ id: 'c1', materialId: 'm1', pageNo: 1, text: '关系模型与数据库', tokenCount: 8 }]
const passages = splitPassages(chunks, 'course')
const fetchMock = vi.fn()
const response = (vectors: number[][]) => ({
  ok: true,
  json: async () => ({
    data: vectors.map((embedding, index) => ({ embedding, index })),
    usage: { total_tokens: 2 },
  }),
})
beforeEach(async () => {
  localStorage.clear()
  vi.stubGlobal('fetch', fetchMock.mockReset())
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => vi.unstubAllGlobals())
it('旧配置没有模式时不能调用模型', async () => {
  await expect(chatCompletion({ ...config, mode: undefined }, messages)).rejects.toThrow('本地模式')
  expect(fetchMock).not.toHaveBeenCalled()
})
it('提前取消的请求不会发送', async () => {
  const c = new AbortController()
  c.abort()
  await expect(chatCompletion(config, messages, { signal: c.signal })).rejects.toThrow('取消')
  await expect(embedTexts(config, ['文本'], { signal: c.signal })).rejects.toThrow('取消')
  expect(fetchMock).not.toHaveBeenCalled()
})
it('切回本地模式取消进行中的模型调用', async () => {
  fetchMock.mockImplementation(
    (_url, options) =>
      new Promise((_resolve, reject) =>
        options.signal.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        ),
      ),
  )
  const pending = chatCompletion(config, messages)
  const check = expect(pending).rejects.toThrow('取消')
  writeSettings({ ...config, mode: 'local' })
  await check
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
it('嵌入请求只使用嵌入地址、密钥、模型及用量标识', async () => {
  fetchMock.mockResolvedValue(response([[1, 0]]))
  await embedTexts(config, ['文本'])
  const [url, options] = fetchMock.mock.calls[0]
  expect(url).toBe('https://embed.test/v1/embeddings')
  expect(options.headers.Authorization).toBe('Bearer embed-key')
  expect(JSON.parse(options.body).model).toBe('embed')
  expect((await db.usage.toArray())[0].model).toBe('embed')
})
it('RAG 标准模式不能触发嵌入接口', async () => {
  await expect(embedTexts({ ...config, mode: 'rag' }, ['文本'])).rejects.toThrow('标准模式')
  expect(fetchMock).not.toHaveBeenCalled()
})
it.each([
  [0, 0],
  [0, 2],
  [0, 0.5],
])('拒绝重复、越界或小数向量索引 %j', async (a, b) => {
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({
      data: [
        { index: a, embedding: [1, 0] },
        { index: b, embedding: [0, 1] },
      ],
    }),
  })
  await expect(embedTexts(config, ['甲', '乙'])).rejects.toThrow('索引')
})
it('切换嵌入服务或向量维度时重建缓存', async () => {
  fetchMock.mockResolvedValue(response([[1, 0]]))
  expect((await hybridRetrieve('关系', passages, 6, undefined, config)).semanticUsed).toBe(true)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  fetchMock.mockClear()
  await hybridRetrieve('关系', passages, 6, undefined, {
    ...config,
    embeddingBaseURL: 'https://other.test/v1',
  })
  expect(fetchMock).toHaveBeenCalledTimes(2)
  fetchMock.mockReset().mockResolvedValue(response([[1, 0, 0]]))
  await hybridRetrieve('关系', passages, 6, undefined, config)
  expect(fetchMock).toHaveBeenCalledTimes(2)
})
it('关闭模式后不再继续索引下一批资料', async () => {
  fetchMock.mockImplementation(async () => {
    writeSettings({ ...config, mode: 'local' })
    return response([[1, 0]])
  })
  const result = await hybridRetrieve('关系', passages, 6, undefined, config)
  expect(result.semanticUsed).toBe(false)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(await db.embeddings.count()).toBe(0)
})
it('相同文本不同出处不能共用回答缓存', () => {
  const other = splitPassages([{ ...chunks[0], id: 'c2', materialId: 'm2', pageNo: 2 }], 'course')
  expect(cacheKeyOf('关系', passages, 'm', 'url')).not.toBe(cacheKeyOf('关系', other, 'm', 'url'))
})
it('先修补充证据也遵守6000字符硬上限', () => {
  const pages = Array.from({ length: 20 }, (_, i) => ({
    ...chunks[0],
    id: 'long' + i,
    text: '关系模型与数据库。'.repeat(180),
  }))
  const pack = buildEvidencePack(
    '关系模型',
    pages,
    'course',
    pages.map((p) => p.id),
  )
  expect(pack.length).toBeGreaterThan(0)
  expect(pack.reduce((sum, p) => sum + p.text.length, 0)).toBeLessThanOrEqual(6000)
})
it('备份完整保留向量与问答历史并兼容旧备份', async () => {
  await db.embeddings.put({
    id: 'e',
    passageId: 'p',
    model: 'm',
    contentHash: 'h',
    vector: [1, 0],
    createdAt: 1,
  })
  await db.ragCache.put({
    key: 'k',
    question: 'q',
    evidenceHash: 'h',
    model: 'm',
    baseURL: 'url',
    promptVersion: 'v',
    result: { statements: [], insufficient: true },
    evidence: [],
    createdAt: 1,
  })
  const before = await exportSnapshot()
  expect(before.tables.embeddings).toHaveLength(1)
  expect(before.tables.ragCache).toHaveLength(1)
  await importSnapshot(before)
  expect((await exportSnapshot()).tables).toEqual(before.tables)
  const legacy = {
    ...before,
    version: 1,
    tables: { ...before.tables, embeddings: undefined, ragCache: undefined },
  }
  await importSnapshot(legacy)
  expect(await db.ragCache.count()).toBe(0)
})
it('拒绝未知版本且不清空已有数据', async () => {
  await db.chunks.put(chunks[0])
  const before = await exportSnapshot()
  await expect(importSnapshot({ ...before, version: 99 })).rejects.toThrow('版本')
  expect(await db.chunks.count()).toBe(1)
})

it('整数分钟分配保留总预算，不逐项四舍五入造成超支', () => {
  const result = roundPlanMinutes(
    [1, 2, 3, 4, 5]
      .map((i) => ({ nodeId: String(i), minutes: 240 / 11 }))
      .concat([{ nodeId: '6', minutes: 120 / 11 }]),
  )
  expect(result.reduce((sum, a) => sum + a.minutes, 0)).toBe(120)
  expect(result.every((a) => Number.isInteger(a.minutes))).toBe(true)
  expect(
    roundPlanMinutes([
      { nodeId: 'a', minutes: 0.4 },
      { nodeId: 'b', minutes: 0.6 },
    ]),
  ).toEqual([{ nodeId: 'b', minutes: 1 }])
  expect(roundPlanMinutes([])).toEqual([])
})
