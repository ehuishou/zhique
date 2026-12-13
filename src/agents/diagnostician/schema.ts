import type { Diagnosis } from '@storage/types'

export interface DiagnosticianInput {
  attemptIds: string[]
}

export interface DiagnosticianOutput {
  diagnoses: Diagnosis[]
}
