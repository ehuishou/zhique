import { db } from '../db'
import type { EmbeddingRecord } from '../types'
import { createRepository } from './base'

export const embeddingsRepository = {
  ...createRepository<EmbeddingRecord>(db.embeddings),
  getMany: (ids: readonly string[]) => db.embeddings.bulkGet([...ids]),
  putMany: (records: EmbeddingRecord[]) => db.embeddings.bulkPut(records),
}