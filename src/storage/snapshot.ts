import { db } from './db'
import type {
  Attempt,
  Chunk,
  Diagnosis,
  DomainEvent,
  Item,
  KnowledgeEdge,
  KnowledgeNode,
  Mastery,
  Material,
  Plan,
  UsageRecord,
  RagCacheRecord,
  EmbeddingRecord,
} from './types'

export interface Snapshot {
  version: number
  exportedAt: number
  tables: {
    materials: Material[]
    chunks: Chunk[]
    nodes: KnowledgeNode[]
    edges: KnowledgeEdge[]
    items: Item[]
    attempts: Attempt[]
    diagnoses: Diagnosis[]
    mastery: Mastery[]
    plans: Plan[]
    events: DomainEvent[]
    usage: UsageRecord[]
    ragCache?: RagCacheRecord[]
    embeddings?: EmbeddingRecord[]
  }
}

export async function exportSnapshot(): Promise<Snapshot> {
  return db.transaction('r', db.tables, async () => ({
    version: 2,
    exportedAt: Date.now(),
    tables: {
      materials: await db.materials.toArray(),
      chunks: await db.chunks.toArray(),
      nodes: await db.nodes.toArray(),
      edges: await db.edges.toArray(),
      items: await db.items.toArray(),
      attempts: await db.attempts.toArray(),
      diagnoses: await db.diagnoses.toArray(),
      mastery: await db.mastery.toArray(),
      plans: await db.plans.toArray(),
      events: await db.events.toArray(),
      usage: await db.usage.toArray(),
      ragCache: await db.ragCache.toArray(),
      embeddings: await db.embeddings.toArray(),
    },
  }))
}

export interface ImportSnapshotOptions {
  reset?: boolean
}

export async function importSnapshot(
  snapshot: Snapshot,
  options: ImportSnapshotOptions = {},
): Promise<void> {
  if (!snapshot || ![1, 2].includes(snapshot.version) || !snapshot.tables)
    throw new Error('不支持的备份版本')
  const required = [
    'materials',
    'chunks',
    'nodes',
    'edges',
    'items',
    'attempts',
    'diagnoses',
    'mastery',
    'plans',
    'events',
  ] as const
  if (required.some((name) => !Array.isArray(snapshot.tables[name])))
    throw new Error('备份数据不完整')
  const { reset = true } = options
  await db.transaction('rw', db.tables, async () => {
    if (reset) {
      await Promise.all(db.tables.map((table) => table.clear()))
    }
    await db.materials.bulkPut(snapshot.tables.materials)
    await db.chunks.bulkPut(snapshot.tables.chunks)
    await db.nodes.bulkPut(snapshot.tables.nodes)
    await db.edges.bulkPut(snapshot.tables.edges)
    await db.items.bulkPut(snapshot.tables.items)
    await db.attempts.bulkPut(snapshot.tables.attempts)
    await db.diagnoses.bulkPut(snapshot.tables.diagnoses)
    await db.mastery.bulkPut(snapshot.tables.mastery)
    await db.plans.bulkPut(snapshot.tables.plans)
    await db.events.bulkPut(snapshot.tables.events)
    await db.usage.bulkPut(snapshot.tables.usage ?? [])
    await db.ragCache.bulkPut(snapshot.tables.ragCache ?? [])
    await db.embeddings.bulkPut(snapshot.tables.embeddings ?? [])
  })
}
