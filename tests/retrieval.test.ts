// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { contentHash, retrieve, splitPassages, terms } from '../src/core/retrieval'

const page = (id: string, materialId: string, pageNo: number, text: string) => ({
  id,
  materialId,
  pageNo,
  text,
})

describe('terms（中英文分词）', () => {
  it('英文按词、中文按二元字组', () => {
    expect(terms('Hello World')).toEqual(['hello', 'world'])
    expect(terms('关系模型')).toEqual(['关系', '系模', '模型'])
    expect(terms('关系模型 relational')).toContain('relational')
    expect(terms('关系模型 relational')).toContain('关系')
  })

  it('单字中文保留，空文本返回空', () => {
    expect(terms('锁')).toEqual(['锁'])
    expect(terms('')).toEqual([])
  })
})

describe('splitPassages（重叠分块）', () => {
  it('每条片段都能用偏移定位回原始页文本', () => {
    const text = '数据库原理'.repeat(400)
    const passages = splitPassages([page('c1', 'm1', 3, text)], 'course-1')
    expect(passages.length).toBeGreaterThan(1)
    for (const p of passages) {
      expect(text.slice(p.startOffset, p.endOffset)).toBe(p.text)
      expect(p.courseId).toBe('course-1')
      expect(p.sourceChunkId).toBe('c1')
      expect(p.pageNo).toBe(3)
      expect(p.contentHash).toBe(contentHash(p.text))
    }
  })

  it('短文本只有一条，空白文本不产生片段', () => {
    expect(splitPassages([page('c1', 'm1', 1, '短文本')], 'c')).toHaveLength(1)
    expect(splitPassages([page('c1', 'm1', 1, '  ')], 'c')).toHaveLength(0)
  })

  it('相邻片段存在重叠（800 窗口 / 680 步长）', () => {
    const passages = splitPassages([page('c1', 'm1', 1, 'x'.repeat(1500))], 'c')
    expect(passages[0].endOffset).toBe(800)
    expect(passages[1].startOffset).toBe(680)
  })
})

describe('retrieve（BM25 检索）', () => {
  const chunks = [
    page('c1', 'm1', 1, '关系模型是数据库的核心。关系代数包含选择、投影、连接。'.repeat(30)),
    page('c2', 'm1', 2, 'B+树是一种平衡多路搜索树。'.repeat(30)),
    page('c3', 'm2', 1, '隔离级别与脏读、不可重复读、幻读。'.repeat(30)),
  ]
  const passages = splitPassages(chunks, 'course-1')

  it('中文关键词可检索且无需 API Key', () => {
    const hits = retrieve('关系模型', passages)
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0].sourceChunkId).toBe('c1')
  })

  it('英文关键词可检索', () => {
    const mixed = splitPassages([page('c9', 'm1', 1, 'B+tree is a balanced tree')], 'course-1')
    expect(retrieve('balanced', mixed).length).toBeGreaterThan(0)
  })

  it('按资料限定范围', () => {
    const hits = retrieve('隔离级别', passages, 6, { materialId: 'm2' })
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((h) => h.materialId === 'm2')).toBe(true)
  })

  it('按课程限定范围', () => {
    const other = splitPassages(chunks, 'course-2')
    const hits = retrieve('关系', [...passages, ...other], 6, { courseId: 'course-2' })
    expect(hits.every((h) => h.courseId === 'course-2')).toBe(true)
  })

  it('空查询或无命中返回空', () => {
    expect(retrieve('', passages)).toEqual([])
    expect(retrieve('不存在的词xyz', passages)).toEqual([])
  })

  it('去掉同页高度重叠的命中片段', () => {
    const text = '关系模型与关系代数。'.repeat(100)
    const ps = splitPassages([page('c1', 'm1', 1, text)], 'c')
    const hits = retrieve('关系模型', ps, 10)
    expect(new Set(hits.map((h) => h.sourceChunkId)).size).toBe(hits.length)
  })

  it('Top-K 限制', () => {
    expect(retrieve('的', passages, 2).length).toBeLessThanOrEqual(2)
  })
})