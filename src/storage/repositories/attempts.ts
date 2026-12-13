import { db } from '../db'
import type { Attempt, AttemptMode } from '../types'
import { createRepository } from './base'

export const attemptsRepository = {
  ...createRepository<Attempt>(db.attempts),
  byUser: (userId: string) => db.attempts.where('userId').equals(userId).toArray(),
  byItem: (itemId: string) => db.attempts.where('itemId').equals(itemId).toArray(),
  byMode: (mode: AttemptMode) => db.attempts.where('mode').equals(mode).toArray(),
}
