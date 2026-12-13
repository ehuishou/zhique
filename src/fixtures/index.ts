import type { KnowledgeEdge, KnowledgeNode } from '@storage/types'

export interface FixtureGraph {
  nodes: KnowledgeNode[]
  edges: KnowledgeEdge[]
}

export const fixtureGraph: FixtureGraph = {
  nodes: [
    {
      id: 'fixture-node-1',
      courseId: 'course-db-principles',
      name: '示例知识点',
      desc: '离线演示用占位节点',
      bloom: 'understand',
      difficulty: 2,
      sourceChunkIds: [],
    },
    {
      id: 'fixture-node-2',
      courseId: 'course-db-principles',
      name: '示例前置知识',
      desc: '离线演示用占位节点',
      bloom: 'remember',
      difficulty: 1,
      sourceChunkIds: [],
    },
  ],
  edges: [
    {
      id: 'fixture-edge-1',
      courseId: 'course-db-principles',
      src: 'fixture-node-2',
      dst: 'fixture-node-1',
      type: 'prerequisite',
      weight: 1,
    },
  ],
}
