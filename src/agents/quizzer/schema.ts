import type { Item } from '@storage/types'
import type { LlmSettings } from '@llm/settings'
import type { Passage } from '@core/retrieval'

export interface QuizzerInput {
  nodeId: string
  nodeName: string
  courseId: string
  evidence: readonly Passage[]
  count: number
  settings: LlmSettings
  signal?: AbortSignal
}

export interface QuizzerOutput {
  questions: Item[]
}
