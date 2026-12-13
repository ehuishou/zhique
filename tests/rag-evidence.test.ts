import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { splitPassages } from '../src/core/retrieval'
import { buildEvidencePack, cacheKeyOf } from '../src/services/rag'
import { db } from '../src/storage/db'
import { ragCacheRepository } from '../src/storage/repositories/rag-cache'

const page = (id: string, materialId: string, pageNo: number, text: string) => ({
  id,
  materialId,
  pageNo,
  text,
})

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('buildEvidencePack', () => {
  const chunks = [
    page('c1', 'm1', 1, '关系模型是数据库的核心。'.repeat(40)),
    page('c2', 'm1', 2, 'B+树是平衡多路搜索树。'.repeat(40)),
  ]

  it('返回与问题相关的检索片段', () => {
    const pack = buildEvidencePack('关系模型', chunks, 'course-1')
    expect(pack.length).toBeGreaterThan(0)
    expect(pack[0].courseId).toBe('course-1')
  })

  it('可补充先修节点出处并去重', () => {
    const pack = buildEvidencePack('关系模型', chunks, 'course-1', ['c1', 'c2'])
    const ids = new Set(pack.map((p) => p.sourceChunkId))
    expect(ids.has('c1')).toBe(true)
    expect(ids.has('c2')).toBe(true)
    expect(pack.length).toBe(new Set(pack.map((p) => p.id)).size)
  })

  it('证据包总长度受限', () => {
    const long = [page('c9', 'm1', 1, '关系模型与范式。'.repeat(2000))]
    const pack = buildEvidencePack('关系模型', long, 'course-1')
    const total = pack.reduce((sum, p) => sum + p.text.length, 0)
    expect(total).toBeLessThanOrEqual(6000 + 800)
  })
})

describe('cacheKeyOf', () => {
  const evidence = splitPassages([page('c1', 'm1', 1, '关系模型与关系代数')], 'course-1')

  it('同输入产生同键（可复用缓存）', () => {
    expect(cacheKeyOf('问题', evidence, 'm', 'https://a.test')).toBe(
      cacheKeyOf('问题', evidence, 'm', 'https://a.test'),
    )
  })

  it('问题、证据版本、模型、接口配置任一变化都改变缓存键', () => {
    const base = cacheKeyOf('问题', evidence, 'm', 'https://a.test')
    expect(cacheKeyOf('另一个问题', evidence, 'm', 'https://a.test')).not.toBe(base)
    expect(cacheKeyOf('问题', evidence, 'other-model', 'https://a.test')).not.toBe(base)
    expect(cacheKeyOf('问题', evidence, 'm', 'https://b.test')).not.toBe(base)
    const changed = splitPassages([page('c1', 'm1', 1, '内容已修改')], 'course-1')
    expect(cacheKeyOf('问题', changed, 'm', 'https://a.test')).not.toBe(base)
  })
})

describe('ragCacheRepository', () => {
  it('缓存写入后可读取（重复请求可复用）', async () => {
    const evidence = splitPassages([page('c1', 'm1', 1, '关系模型')], 'course-1')
    const key = cacheKeyOf('问题', evidence, 'm', 'https://a.test')
    await ragCacheRepository.put({
      key,
      question: '问题',
      evidenceHash: 'hash',
      model: 'm',
      baseURL: 'https://a.test',
      promptVersion: 'rag-answer-v1',
      result: { statements: [{ text: '解释', citations: [evidence[0].id] }], insufficient: false },
      evidence: evidence.map((p) => ({
        id: p.id,
        pageNo: p.pageNo,
        materialId: p.materialId,
        text: p.text,
      })),
      createdAt: Date.now(),
    })
    const cached = await ragCacheRepository.get(key)
    expect(cached).toBeDefined()
    expect(cached?.question).toBe('问题')
    expect(cached?.evidence[0].text).toBe('关系模型')
    expect((await ragCacheRepository.recent(5)).length).toBe(1)
  })
})