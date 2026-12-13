// @vitest-environment node
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/storage/db'
import { seedDatabase } from '../src/storage/seed'
import { exportSnapshot, importSnapshot } from '../src/storage/snapshot'

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('seedDatabase', () => {
  it('写入《数据库原理》演示数据（nodes=10 / items=20 / edges=6）', async () => {
    await seedDatabase({ reset: true })
    expect(await db.nodes.count()).toBe(10)
    expect(await db.items.count()).toBe(20)
    expect(await db.edges.count()).toBe(6)
    expect(await db.materials.count()).toBe(1)
    expect(await db.chunks.count()).toBe(8)
    expect(await db.mastery.count()).toBe(10)
    expect(await db.events.count()).toBe(1)
  })

  it('题目构成：15 选择 + 5 填空，全部 verified', async () => {
    await seedDatabase({ reset: true })
    const items = await db.items.toArray()
    expect(items.filter((item) => item.kind === 'choice')).toHaveLength(15)
    expect(items.filter((item) => item.kind === 'blank')).toHaveLength(5)
    expect(items.every((item) => item.verified === 'verified')).toBe(true)
  })

  it('边构成：4 条 prerequisite + 2 条 confusable', async () => {
    await seedDatabase({ reset: true })
    const edges = await db.edges.toArray()
    expect(edges.filter((edge) => edge.type === 'prerequisite')).toHaveLength(4)
    expect(edges.filter((edge) => edge.type === 'confusable')).toHaveLength(2)
  })

  it('reset 会先清空旧数据', async () => {
    await db.nodes.put({
      id: 'stale-node',
      courseId: 'course-old',
      name: '旧数据',
      desc: '',
      bloom: 'remember',
      difficulty: 1,
      sourceChunkIds: [],
    })
    await seedDatabase({ reset: true })
    expect(await db.nodes.count()).toBe(10)
    expect(await db.nodes.get('stale-node')).toBeUndefined()
  })
})

describe('snapshot', () => {
  it('exportSnapshot → importSnapshot 后数据完全一致（深比较）', async () => {
    await seedDatabase({ reset: true })
    const before = await exportSnapshot()

    await importSnapshot(before, { reset: true })
    const after = await exportSnapshot()

    expect(after.tables).toEqual(before.tables)
  })

  it('importSnapshot 可恢复到空库', async () => {
    await seedDatabase({ reset: true })
    const snapshot = await exportSnapshot()

    await Promise.all(db.tables.map((table) => table.clear()))
    expect(await db.nodes.count()).toBe(0)

    await importSnapshot(snapshot, { reset: true })
    expect(await db.nodes.count()).toBe(10)
    expect(await db.items.count()).toBe(20)
    expect(await db.edges.count()).toBe(6)
  })
})