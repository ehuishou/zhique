import { db } from '../db'
import type { Diagnosis } from '../types'
import { createRepository } from './base'

export const diagnosesRepository = {
  ...createRepository<Diagnosis>(db.diagnoses),
  byAttempt: (attemptId: string) => db.diagnoses.where('attemptId').equals(attemptId).toArray(),
}
