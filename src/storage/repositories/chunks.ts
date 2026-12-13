import { db } from '../db'
import type { Chunk } from '../types'
import { createRepository } from './base'

export const chunksRepository = {
  ...createRepository<Chunk>(db.chunks),
  byMaterial: (materialId: string) => db.chunks.where('materialId').equals(materialId).toArray(),
  byMaterialAndPage: (materialId: string, pageNo: number) =>
    db.chunks.where('[materialId+pageNo]').equals([materialId, pageNo]).first(),
}