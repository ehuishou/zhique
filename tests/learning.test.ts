// @vitest-environment node
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/storage/db'
import { COURSE_ID, DEMO_USER_ID } from '../src/storage/seed'
import {
  buildLocalGraphDraft,
  saveGraphDraft,
  recordAttempt,
  generatePlan,
  validateGraph,
} from '../src/services/learning'
import type { Chunk } from '../src/storage/types'
const chunk: Chunk = {
  id: 'source',
  materialId: 'material',
  pageNo: 1,
  text: '主键：唯一标识一行的数据。\n外键：引用其他表主键的列。',
  tokenCount: 20,
}
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await db.materials.add({
    id: 'material',
    courseId: COURSE_ID,
    kind: 'notes',
    filename: 'notes.pdf',
    pages: 1,
    status: 'ready',
    uploadedAt: 1,
  })
  await db.chunks.add(chunk)
})
const draft = () => buildLocalGraphDraft([chunk])
const input = (submissionId = 'answer') => ({
  submissionId,
  itemId: 'source-question-local-source-0',
  answer: '主键',
  confidence: 0.8,
  mode: 'practice' as const,
  latencyMs: 1000,
})
describe('learning loop integration', () => {
  it('keeps sources and does not invent prerequisites', () => {
    const d = draft()
    expect(d.nodes).toHaveLength(2)
    expect(d.nodes[0].sourceChunkIds).toEqual(['source'])
    expect(d.edges.every((e) => e.type !== 'prerequisite')).toBe(true)
  })
  it('rebuilding keeps history, question text and mastery', async () => {
    await saveGraphDraft(draft())
    await recordAttempt(input())
    const before = await db.mastery.toArray()
    const questions = await db.items.toArray()
    await saveGraphDraft(draft())
    expect(await db.items.toArray()).toEqual(questions)
    expect(await db.mastery.toArray()).toEqual(before)
    expect(await db.attempts.count()).toBe(1)
  })
  it('rejects missing sources without partial writes', async () => {
    const d = draft()
    d.nodes[0].sourceChunkIds = ['missing']
    await expect(saveGraphDraft(d)).rejects.toThrow('出处')
    expect(await db.nodes.count()).toBe(0)
    expect(await db.events.count()).toBe(0)
  })
  it('rejects prerequisite cycles', () => {
    const d = draft()
    d.edges = [
      {
        id: 'a',
        courseId: COURSE_ID,
        src: d.nodes[0].id,
        dst: d.nodes[1].id,
        type: 'prerequisite',
        weight: 1,
      },
      {
        id: 'b',
        courseId: COURSE_ID,
        src: d.nodes[1].id,
        dst: d.nodes[0].id,
        type: 'prerequisite',
        weight: 1,
      },
    ]
    expect(() => validateGraph(d.nodes, d.edges)).toThrow('循环')
  })
  it('deduplicates concurrent submissions and records before/after evidence', async () => {
    await saveGraphDraft(draft())
    await Promise.all([recordAttempt(input()), recordAttempt(input())])
    expect(await db.attempts.count()).toBe(1)
    expect((await db.mastery.get([DEMO_USER_ID, 'local-source-0']))?.evidenceN).toBe(1)
    const events = await db.events.where('type').equals('attempt_recorded').toArray()
    expect(events).toHaveLength(1)
    expect(events[0].payload).toMatchObject({
      changes: [{ before: { evidenceN: 0 }, after: { evidenceN: 1 } }],
    })
  })
  it('rolls back mastery and attempt if a late validation fails', async () => {
    await saveGraphDraft(draft())
    const before = await db.mastery.toArray()
    await expect(recordAttempt({ ...input(), probeFor: 'missing' })).rejects.toThrow()
    expect(await db.attempts.count()).toBe(0)
    expect(await db.mastery.toArray()).toEqual(before)
    expect(await db.events.where('type').equals('attempt_recorded').count()).toBe(0)
  })
  it('creates an unconfirmed diagnosis then links a matching probe', async () => {
    await saveGraphDraft(draft())
    await recordAttempt({ ...input(), answer: '错答' })
    const d = (await db.diagnoses.toArray())[0]
    expect(d.confirmed).toBe(false)
    expect(d.confidence).toBe(0)
    await recordAttempt({ ...input('probe'), probeFor: d.id, mode: 'diagnostic' })
    expect(await db.diagnoses.get(d.id)).toMatchObject({
      probeAttemptId: 'probe',
      confirmed: false,
    })
    expect(await db.events.where('type').equals('diagnosis_created').count()).toBe(1)
  })
  it('rejects unverified questions', async () => {
    await saveGraphDraft(draft())
    await db.items.update(input().itemId, { verified: 'pending' })
    await expect(recordAttempt(input())).rejects.toThrow('尚未验证')
  })
  it('generates a budgeted plan and preserves superseded plans', async () => {
    await saveGraphDraft(draft())
    const exam = Date.now() + 7 * 86400000
    const first = await generatePlan(30, exam)
    expect(first.allocations.reduce((n, a) => n + a.minutes, 0)).toBeCloseTo(210)
    const next = await generatePlan(45, exam)
    expect(next.allocations.reduce((n, a) => n + a.minutes, 0)).toBeCloseTo(315)
    expect((await db.plans.get(first.id))?.supersededBy).toBe(next.id)
    expect(await db.events.where('type').equals('plan_written').count()).toBe(2)
  })
})
