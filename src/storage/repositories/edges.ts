import { db } from '../db'
import type { EdgeType, KnowledgeEdge } from '../types'
import { createRepository } from './base'

export const edgesRepository = {
  ...createRepository<KnowledgeEdge>(db.edges),
  byCourse: (courseId: string) => db.edges.where('courseId').equals(courseId).toArray(),
  bySrc: (nodeId: string) => db.edges.where('src').equals(nodeId).toArray(),
  byDst: (nodeId: string) => db.edges.where('dst').equals(nodeId).toArray(),
  byType: (type: EdgeType) => db.edges.where('type').equals(type).toArray(),
}