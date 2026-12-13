import { db } from '../db'
import type { RagCacheRecord } from '../types'

export const ragCacheRepository = {
  all: () => db.ragCache.toArray(),
  get: (key: string) => db.ragCache.get(key),
  put: (record: RagCacheRecord) => db.ragCache.put(record),
  recent: (limit = 10) => db.ragCache.orderBy('createdAt').reverse().limit(limit).toArray(),
}