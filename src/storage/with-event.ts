import { uuid } from '@core/utils'
import { db } from './db'
import type { DomainEvent, EventType } from './types'

export interface EventDraft {
  userId: string
  type: EventType
  payload: unknown
  ts?: number
}

export async function withEvent<T>(draft: EventDraft, operation: () => Promise<T>): Promise<T> {
  return db.transaction('rw', db.tables, async () => {
    const event: DomainEvent = {
      id: uuid(),
      userId: draft.userId,
      type: draft.type,
      payload: draft.payload,
      ts: draft.ts ?? Date.now(),
    }
    await db.events.put(event)
    return operation()
  })
}
