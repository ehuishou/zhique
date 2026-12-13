// @vitest-environment node
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/storage/db'
import { attemptsRepository } from '../src/storage/repositories/attempts'
import { chunksRepository } from '../src/storage/repositories/chunks'
import { diagnosesRepository } from '../src/storage/repositories/diagnoses'
import { edgesRepository } from '../src/storage/repositories/edges'
import { eventsRepository } from '../src/storage/repositories/events'
import { itemsRepository } from '../src/storage/repositories/items'
import { masteryRepository } from '../src/storage/repositories/mastery'
import { materialsRepository } from '../src/storage/repositories/materials'
import { nodesRepository } from '../src/storage/repositories/nodes'
import { plansRepository } from '../src/storage/repositories/plans'
import type {
  Attempt,
  Chunk,
  Diagnosis,
  Item,
  KnowledgeEdge,
  KnowledgeNode,
  Mastery,
  Material,
  Plan,
} from '../src/storage/types'
import { withEvent } from '../src/storage/with-event'

const COURSE = 'course-test'

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('materialsRepository', () => {
  it('put / get / byCourse / byStatus / remove', async () => {
    const material: Material = {
      id: 'm1',
      courseId: COURSE,
      kind: 'slides',
      filename: 'a.pdf',
      pages: 3,
      status: 'ready',
      uploadedAt: 1,
    }
    await materialsRepository.put(material)
    expect(await materialsRepository.get('m1')).toEqual(material)
    expect(await materialsRepository.byCourse(COURSE)).toHaveLength(1)
    expect(await materialsRepository.byStatus('ready')).toHaveLength(1)
    await materialsRepository.remove('m1')
    expect(await materialsRepository.get('m1')).toBeUndefined()
  })
})

describe('chunksRepository', () => {
  it('put / get / byMaterial / byMaterialAndPage', async () => {
    const chunk: Chunk = {
      id: 'c1',
      materialId: 'm1',
      pageNo: 2,
      text: 'hello',
      tokenCount: 5,
    }
    await chunksRepository.put(chunk)
    expect(await chunksRepository.get('c1')).toEqual(chunk)
    expect(await chunksRepository.byMaterial('m1')).toHaveLength(1)
    expect(await chunksRepository.byMaterialAndPage('m1', 2)).toEqual(chunk)
    expect(await chunksRepository.byMaterialAndPage('m1', 3)).toBeUndefined()
  })
})

describe('nodesRepository', () => {
  it('put / get / byCourse / bySourceChunk（MultiEntry 索引）', async () => {
    const node: KnowledgeNode = {
      id: 'n1',
      courseId: COURSE,
      name: '索引',
      desc: '',
      bloom: 'understand',
      difficulty: 2,
      sourceChunkIds: ['c1', 'c2'],
    }
    await nodesRepository.put(node)
    expect(await nodesRepository.get('n1')).toEqual(node)
    expect(await nodesRepository.byCourse(COURSE)).toHaveLength(1)
    expect(await nodesRepository.byName('索引')).toHaveLength(1)
    expect(await nodesRepository.bySourceChunk('c2')).toHaveLength(1)
    expect(await nodesRepository.bySourceChunk('c9')).toHaveLength(0)
  })
})

describe('edgesRepository', () => {
  it('put / get / bySrc / byDst / byType', async () => {
    const edge: KnowledgeEdge = {
      id: 'e1',
      courseId: COURSE,
      src: 'n1',
      dst: 'n2',
      type: 'prerequisite',
      weight: 1,
    }
    await edgesRepository.put(edge)
    expect(await edgesRepository.get('e1')).toEqual(edge)
    expect(await edgesRepository.bySrc('n1')).toHaveLength(1)
    expect(await edgesRepository.byDst('n2')).toHaveLength(1)
    expect(await edgesRepository.byType('prerequisite')).toHaveLength(1)
    expect(await edgesRepository.byCourse(COURSE)).toHaveLength(1)
  })
})

describe('itemsRepository', () => {
  it('put / get / byNode（MultiEntry 索引） / byVerified', async () => {
    const item: Item = {
      id: 'i1',
      courseId: COURSE,
      nodeIds: ['n1', 'n2'],
      kind: 'choice',
      stem: '题干',
      options: ['A', 'B'],
      answer: 'A',
      rubric: '',
      difficulty: 2,
      sourceChunkIds: ['c1'],
      verified: 'verified',
      createdAt: 1,
    }
    await itemsRepository.put(item)
    expect(await itemsRepository.get('i1')).toEqual(item)
    expect(await itemsRepository.byNode('n2')).toHaveLength(1)
    expect(await itemsRepository.byVerified('verified')).toHaveLength(1)
    expect(await itemsRepository.byCourse(COURSE)).toHaveLength(1)
  })
})

describe('attemptsRepository', () => {
  it('put / get / byUser / byItem / byMode', async () => {
    const attempt: Attempt = {
      id: 'a1',
      userId: 'u1',
      itemId: 'i1',
      answer: 'A',
      correct: true,
      latencyMs: 100,
      confidence: 0.9,
      mode: 'practice',
      ts: 1,
    }
    await attemptsRepository.put(attempt)
    expect(await attemptsRepository.get('a1')).toEqual(attempt)
    expect(await attemptsRepository.byUser('u1')).toHaveLength(1)
    expect(await attemptsRepository.byItem('i1')).toHaveLength(1)
    expect(await attemptsRepository.byMode('practice')).toHaveLength(1)
  })
})

describe('diagnosesRepository', () => {
  it('put / get / byAttempt', async () => {
    const diagnosis: Diagnosis = {
      id: 'd1',
      attemptId: 'a1',
      errorType: 'knowledge_gap',
      hypothesisRank: 1,
      confidence: 0.8,
      confirmed: false,
    }
    await diagnosesRepository.put(diagnosis)
    expect(await diagnosesRepository.get('d1')).toEqual(diagnosis)
    expect(await diagnosesRepository.byAttempt('a1')).toHaveLength(1)
  })
})

describe('masteryRepository', () => {
  it('put（复合主键） / get / byUser / remove', async () => {
    const record: Mastery = {
      userId: 'u1',
      nodeId: 'n1',
      theta: 0,
      alpha: 1,
      beta: 0,
      evidenceN: 0,
      lastSeen: 0,
      nextReview: 0,
      stability: 0,
    }
    await masteryRepository.put(record)
    expect(await masteryRepository.get('u1', 'n1')).toEqual(record)
    expect(await masteryRepository.get('u1', 'nX')).toBeUndefined()
    expect(await masteryRepository.byUser('u1')).toHaveLength(1)
    await masteryRepository.remove('u1', 'n1')
    expect(await masteryRepository.get('u1', 'n1')).toBeUndefined()
  })
})

describe('plansRepository', () => {
  it('put / get / byUser / byDate', async () => {
    const plan: Plan = {
      id: 'p1',
      courseId: COURSE,
      userId: 'u1',
      date: '2026-12-06',
      allocations: [{ nodeId: 'n1', minutes: 20, activity: '复习' }],
      rationale: '',
    }
    await plansRepository.put(plan)
    expect(await plansRepository.get('p1')).toEqual(plan)
    expect(await plansRepository.byUser('u1')).toHaveLength(1)
    expect(await plansRepository.byDate('2026-12-06')).toHaveLength(1)
    expect(await plansRepository.byCourse(COURSE)).toHaveLength(1)
  })
})

describe('eventsRepository', () => {
  it('put / get / byUser / byUserSince（复合索引范围查询）', async () => {
    await eventsRepository.put({
      id: 'ev1',
      userId: 'u1',
      type: 'attempt_recorded',
      payload: {},
      ts: 100,
    })
    await eventsRepository.put({
      id: 'ev2',
      userId: 'u1',
      type: 'mastery_updated',
      payload: {},
      ts: 200,
    })
    expect(await eventsRepository.byUser('u1')).toHaveLength(2)
    expect(await eventsRepository.byType('mastery_updated')).toHaveLength(1)
    expect(await eventsRepository.byUserSince('u1', 150)).toHaveLength(1)
    expect(await eventsRepository.byUserSince('u1', 100)).toHaveLength(2)
  })
})

describe('withEvent', () => {
  it('成功时 event 与业务数据同时写入', async () => {
    const attempt: Attempt = {
      id: 'a1',
      userId: 'u1',
      itemId: 'i1',
      answer: 'A',
      correct: true,
      latencyMs: 100,
      confidence: 0.9,
      mode: 'practice',
      ts: 5,
    }
    await withEvent(
      { userId: 'u1', type: 'attempt_recorded', payload: { attemptId: 'a1' }, ts: 5 },
      () => db.attempts.put(attempt),
    )
    expect(await attemptsRepository.get('a1')).toEqual(attempt)
    expect(await eventsRepository.byUser('u1')).toHaveLength(1)
  })

  it('失败时 events 与业务表一起回滚', async () => {
    const record: Mastery = {
      userId: 'u1',
      nodeId: 'n1',
      theta: 1,
      alpha: 1,
      beta: 0,
      evidenceN: 1,
      lastSeen: 5,
      nextReview: 0,
      stability: 0,
    }
    await expect(
      withEvent({ userId: 'u1', type: 'mastery_updated', payload: {}, ts: 5 }, async () => {
        await db.mastery.put(record)
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect(await eventsRepository.all()).toHaveLength(0)
    expect(await db.mastery.toArray()).toHaveLength(0)
  })
})