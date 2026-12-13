import { db } from '../db'
import type { Mastery } from '../types'

export const masteryRepository = {
  all: () => db.mastery.toArray(),
  get: (userId: string, nodeId: string) => db.mastery.get([userId, nodeId]),
  byUser: (userId: string) => db.mastery.where('userId').equals(userId).toArray(),
  put: (record: Mastery) => db.mastery.put(record),
  remove: (userId: string, nodeId: string) => db.mastery.delete([userId, nodeId]),
}