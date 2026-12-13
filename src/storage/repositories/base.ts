import type { Table } from 'dexie'

export interface Repository<T extends { id: string }> {
  all(): Promise<T[]>
  get(id: string): Promise<T | undefined>
  put(item: T): Promise<string>
  remove(id: string): Promise<void>
}

export function createRepository<T extends { id: string }>(table: Table<T, string>): Repository<T> {
  return {
    all: () => table.toArray(),
    get: (id) => table.get(id),
    put: (item) => table.put(item),
    remove: (id) => table.delete(id),
  }
}
