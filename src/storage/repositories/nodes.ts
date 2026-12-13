import { db } from '../db'
import type { KnowledgeNode } from '../types'
import { createRepository } from './base'

export const nodesRepository = {
  ...createRepository<KnowledgeNode>(db.nodes),
  byCourse: (courseId: string) => db.nodes.where('courseId').equals(courseId).toArray(),
  byName: (name: string) => db.nodes.where('name').equals(name).toArray(),
  bySourceChunk: (chunkId: string) => db.nodes.where('sourceChunkIds').equals(chunkId).toArray(),
}