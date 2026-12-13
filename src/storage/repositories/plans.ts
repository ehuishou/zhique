import { db } from '../db'
import type { Plan } from '../types'
import { createRepository } from './base'

export const plansRepository = {
  ...createRepository<Plan>(db.plans),
  byCourse: (courseId: string) => db.plans.where('courseId').equals(courseId).toArray(),
  byUser: (userId: string) => db.plans.where('userId').equals(userId).toArray(),
  byDate: (date: string) => db.plans.where('date').equals(date).toArray(),
}
