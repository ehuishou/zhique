import type { Plan } from '@storage/types'

export interface PlannerInput {
  diagnosisIds: string[]
}

export interface PlannerOutput {
  planItems: Plan[]
}
