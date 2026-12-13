import Dexie from 'dexie'
import { db } from '../db'
import type { DomainEvent, EventType } from '../types'
import { createRepository } from './base'

export const eventsRepository = {
  ...createRepository<DomainEvent>(db.events),
  byUser: (userId: string) => db.events.where('userId').equals(userId).toArray(),
  byType: (type: EventType) => db.events.where('type').equals(type).toArray(),
  byUserSince: (userId: string, since: number) =>
    db.events.where('[userId+ts]').between([userId, since], [userId, Dexie.maxKey]).toArray(),
}