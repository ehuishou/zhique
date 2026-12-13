export type AttributionCause = 'knowledge_gap' | 'careless' | 'misread' | 'other'

export interface AttributorInput {
  attemptId: string
}

export interface AttributorOutput {
  cause: AttributionCause
  note: string
}
