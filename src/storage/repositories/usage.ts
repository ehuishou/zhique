import { db } from '../db'
import type { UsageRecord } from '../types'
import { createRepository } from './base'

export const usageRepository = {
  ...createRepository<UsageRecord>(db.usage),
  recent: (limit = 20) => db.usage.orderBy('ts').reverse().limit(limit).toArray(),
}