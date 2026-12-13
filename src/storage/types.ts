export type MaterialKind = 'slides' | 'textbook' | 'notes' | 'exercise'
export type MaterialStatus = 'pending' | 'parsing' | 'ready' | 'failed'

export interface Material {
  id: string
  courseId: string
  kind: MaterialKind
  filename: string
  pages: number
  status: MaterialStatus
  uploadedAt: number
}

export interface Chunk {
  id: string
  materialId: string
  pageNo: number
  text: string
  tokenCount: number
}

export type BloomLevel = 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create'

export interface KnowledgeNode {
  id: string
  courseId: string
  name: string
  desc: string
  bloom: BloomLevel
  difficulty: number
  sourceChunkIds: string[]
}

export type EdgeType = 'prerequisite' | 'contains' | 'related' | 'confusable'

export interface KnowledgeEdge {
  id: string
  courseId: string
  src: string
  dst: string
  type: EdgeType
  weight: number
}

export type ItemKind = 'choice' | 'blank'
export type VerifiedStatus = 'pending' | 'verified' | 'rejected'

export interface Item {
  id: string
  courseId: string
  nodeIds: string[]
  kind: ItemKind
  stem: string
  options: string[]
  answer: string
  rubric: string
  difficulty: number
  sourceChunkIds: string[]
  scoring?: 'exact' | 'self'
  variantOf?: string
  verified: VerifiedStatus
  rejectReason?: string
  createdAt: number
}

export type AttemptMode = 'diagnostic' | 'practice' | 'review' | 'posttest'

export interface Attempt {
  id: string
  userId: string
  itemId: string
  answer: string
  correct: boolean
  latencyMs: number
  confidence: number
  mode: AttemptMode
  ts: number
}

export interface Diagnosis {
  id: string
  attemptId: string
  errorType: string
  hypothesisRank: number
  confidence: number
  probedByItemId?: string
  confirmed: boolean
  evidence?: string
  probeNodeId?: string
  probeAttemptId?: string
}

export interface Mastery {
  userId: string
  nodeId: string
  theta: number
  alpha: number
  beta: number
  evidenceN: number
  lastSeen: number
  nextReview: number
  stability: number
}

export interface PlanAllocation {
  nodeId: string
  minutes: number
  activity: string
}

export interface Plan {
  id: string
  courseId: string
  userId: string
  date: string
  allocations: PlanAllocation[]
  rationale: string
  createdAt?: number
  dailyMinutes?: number
  supersededBy?: string
}

export type EventType =
  | 'material_ingested'
  | 'graph_built'
  | 'attempt_recorded'
  | 'diagnosis_created'
  | 'mastery_updated'
  | 'plan_written'
  | 'seed_performed'
  | 'snapshot_imported'

export interface DomainEvent {
  id: string
  userId: string
  type: EventType
  payload: unknown
  ts: number
}
/** 模型调用用量记录：只保存计量信息（服务/模型/目的/token 数），不记录密钥与请求内容。 */
export interface UsageRecord {
  id: string
  ts: number
  service: string
  model: string
  purpose: string
  promptTokens?: number
  completionTokens?: number
  totalTokens?: number
}
/** 片段嵌入向量缓存：键含片段 id、服务地址与模型名，contentHash 用于内容变化后失效重算。 */
export interface EmbeddingRecord {
  id: string
  passageId: string
  model: string
  contentHash: string
  vector: number[]
  createdAt: number
}

/** RAG 生成结果缓存：键含问题、证据内容版本、模型与接口配置、提示词版本；保存证据快照供关闭 RAG 后查看原文。 */
export interface RagCacheRecord {
  key: string
  question: string
  evidenceHash: string
  model: string
  baseURL: string
  promptVersion: string
  result: unknown
  evidence: { id: string; pageNo: number; materialId: string; text: string }[]
  createdAt: number
}
