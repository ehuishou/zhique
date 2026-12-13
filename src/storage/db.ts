import Dexie, { type Table } from 'dexie'
import type {
  Attempt,
  Chunk,
  Diagnosis,
  DomainEvent,
  EmbeddingRecord,
  Item,
  KnowledgeEdge,
  KnowledgeNode,
  Mastery,
  Material,
  Plan,
  RagCacheRecord,
  UsageRecord,
} from './types'

export class KnowledgeLoopDB extends Dexie {
  materials!: Table<Material, string>
  chunks!: Table<Chunk, string>
  nodes!: Table<KnowledgeNode, string>
  edges!: Table<KnowledgeEdge, string>
  items!: Table<Item, string>
  attempts!: Table<Attempt, string>
  diagnoses!: Table<Diagnosis, string>
  mastery!: Table<Mastery, [string, string]>
  plans!: Table<Plan, string>
  events!: Table<DomainEvent, string>
  usage!: Table<UsageRecord, string>
  ragCache!: Table<RagCacheRecord, string>
  embeddings!: Table<EmbeddingRecord, string>

  constructor() {
    super('knowledgeloop')
    this.version(1).stores({
      materials: 'id, courseId, kind, filename, pages, status, uploadedAt',
      chunks: 'id, materialId, pageNo, text, tokenCount, [materialId+pageNo]',
      nodes: 'id, courseId, name, desc, bloom, difficulty, *sourceChunkIds',
      edges: 'id, courseId, src, dst, type, weight',
      items:
        'id, courseId, *nodeIds, kind, stem, options, answer, rubric, difficulty, *sourceChunkIds, variantOf, verified, rejectReason, createdAt',
      attempts: 'id, userId, itemId, answer, correct, latencyMs, confidence, mode, ts',
      diagnoses: 'id, attemptId, errorType, hypothesisRank, confidence, probedByItemId, confirmed',
      mastery:
        '[userId+nodeId], userId, nodeId, theta, alpha, beta, evidenceN, lastSeen, nextReview, stability',
      plans: 'id, courseId, userId, date, allocations, rationale, supersededBy',
      events: 'id, userId, type, payload, ts, [userId+ts]',
    })
    this.version(2).stores({
      usage: 'id, ts, model',
    })
    this.version(3).stores({
      ragCache: 'key, createdAt, model',
    })
    this.version(4).stores({
      embeddings: 'id, passageId, model, contentHash, createdAt',
    })
  }
}

export const db = new KnowledgeLoopDB()
