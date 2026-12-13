import { db } from '../db'
import type { Item, VerifiedStatus } from '../types'
import { createRepository } from './base'

export const itemsRepository = {
  ...createRepository<Item>(db.items),
  byCourse: (courseId: string) => db.items.where('courseId').equals(courseId).toArray(),
  byNode: (nodeId: string) => db.items.where('nodeIds').equals(nodeId).toArray(),
  byVerified: (verified: VerifiedStatus) => db.items.where('verified').equals(verified).toArray(),
}