import { db } from '../db'
import type { Material, MaterialStatus } from '../types'
import { createRepository } from './base'

export const materialsRepository = {
  ...createRepository<Material>(db.materials),
  byCourse: (courseId: string) => db.materials.where('courseId').equals(courseId).toArray(),
  byStatus: (status: MaterialStatus) => db.materials.where('status').equals(status).toArray(),
}
