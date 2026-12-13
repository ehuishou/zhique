import { allocatePlan, roundPlanMinutes } from '@core/policy'
import { interval, thetaAtSnapshot, updateBeta, updateTheta, MS_PER_DAY } from '@core/kt'
import { uuid } from '@core/utils'
import { db } from '@storage/db'
import { withEvent } from '@storage/with-event'
import { COURSE_ID, DEMO_USER_ID } from '@storage/seed'
import type {
  Attempt,
  AttemptMode,
  Chunk,
  Diagnosis,
  Item,
  KnowledgeEdge,
  KnowledgeNode,
  Mastery,
  Plan,
} from '@storage/types'

export interface GraphDraft {
  nodes: KnowledgeNode[]
  edges: KnowledgeEdge[]
  notices: string[]
  method?: string
}
const prior = (nodeId: string): Mastery => ({
  userId: DEMO_USER_ID,
  nodeId,
  theta: 0,
  alpha: 1,
  beta: 1,
  evidenceN: 0,
  lastSeen: 0,
  nextReview: 0,
  stability: 1,
})
export const normalizeAnswer = (s: string) =>
  s.normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ')

/** Stable source-based identity makes repeated local extraction idempotent. */
export function buildLocalGraphDraft(chunks: readonly Chunk[], courseId = COURSE_ID): GraphDraft {
  const nodes: KnowledgeNode[] = []
  for (const c of chunks) {
    const paragraphs = c.text
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
    for (const [index, text] of paragraphs.entries()) {
      const first = text.split(/[。！？；]/)[0]
      const name = first.split(/[：:]/)[0].trim().slice(0, 40) || `第 ${c.pageNo} 页`
      nodes.push({
        id: `local-${c.id}-${index}`,
        courseId,
        name,
        desc: text,
        bloom: 'understand',
        difficulty: 3,
        sourceChunkIds: [c.id],
      })
    }
  }
  // An explicit mention is a related edge, never an assumed prerequisite.
  const edges: KnowledgeEdge[] = []
  for (const a of nodes)
    for (const b of nodes) {
      if (a.id >= b.id || a.name.length < 2 || b.name.length < 2 || a.name === b.name) continue
      if (a.desc.includes(b.name) || b.desc.includes(a.name))
        edges.push({
          id: `related-${a.id}-${b.id}`,
          courseId,
          src: a.id,
          dst: b.id,
          type: 'related',
          weight: 0.5,
        })
    }
  return {
    nodes,
    edges,
    method: 'local-source-extraction',
    notices: ['本地规则按段落提取，文字提及仅标记为相关。先修关系需人工确认；未使用模型推理。'],
  }
}

export function prerequisiteGraph(edges: readonly KnowledgeEdge[]): Record<string, string[]> {
  const graph: Record<string, string[]> = {}
  for (const e of edges) if (e.type === 'prerequisite') (graph[e.dst] ??= []).push(e.src)
  return graph
}
export function validateGraph(nodes: readonly KnowledgeNode[], edges: readonly KnowledgeEdge[]) {
  const ids = new Set(nodes.map((n) => n.id))
  if (!nodes.length || ids.size !== nodes.length) throw Error('知识点不能为空或重复')
  if (
    nodes.some(
      (n) =>
        !n.name.trim() ||
        !n.desc.trim() ||
        !n.sourceChunkIds.length ||
        !Number.isFinite(n.difficulty) ||
        n.difficulty < 1 ||
        n.difficulty > 5,
    )
  )
    throw Error('知识点名称、内容、出处和 1–5 难度必须有效')
  if (
    edges.some(
      (e) =>
        !ids.has(e.src) ||
        !ids.has(e.dst) ||
        e.src === e.dst ||
        !['prerequisite', 'contains', 'related', 'confusable'].includes(e.type),
    )
  )
    throw Error('关系端点或类型无效')
  const graph = prerequisiteGraph(edges),
    visited = new Set<string>(),
    active = new Set<string>()
  const visit = (id: string) => {
    if (active.has(id)) throw Error('先修关系不能形成循环')
    if (visited.has(id)) return
    active.add(id)
    for (const pre of graph[id] ?? []) visit(pre)
    active.delete(id)
    visited.add(id)
  }
  nodes.forEach((n) => visit(n.id))
}
export function makePracticeItems(nodes: readonly KnowledgeNode[]): Item[] {
  return nodes.map((n) => {
    const definition = n.desc.match(/^([^：:\n]{2,40})[：:]\s*(.+)/s)
    const cloze = definition && normalizeAnswer(definition[1]) === normalizeAnswer(n.name)
    return {
      id: `source-question-${n.id}`,
      courseId: n.courseId,
      nodeIds: [n.id],
      kind: 'blank',
      stem: cloze
        ? `根据资料，填写概念名称：\n____：${definition[2].split(n.name).join('____')}`
        : `用自己的话回忆「${n.name}」的主要内容。`,
      options: [],
      answer: cloze ? n.name : n.desc,
      rubric: cloze
        ? '原文定义填空，按规范化后的概念名称精确匹配；不判定语义同义词。'
        : '主动回忆后对照出处自评，结果不是自动判分。',
      difficulty: n.difficulty,
      sourceChunkIds: [...n.sourceChunkIds],
      verified: 'verified',
      scoring: cloze ? 'exact' : 'self',
      createdAt: Date.now(),
    }
  })
}
export async function saveGraphDraft(draft: GraphDraft): Promise<void> {
  validateGraph(draft.nodes, draft.edges)
  await db.transaction('rw', db.tables, async () => {
    const chunks = await db.chunks.toArray(),
      sources = new Map(chunks.map((c) => [c.id, c]))
    const materials = new Map((await db.materials.toArray()).map((m) => [m.id, m]))
    for (const n of draft.nodes)
      for (const id of n.sourceChunkIds) {
        const c = sources.get(id)
        if (!c || materials.get(c.materialId)?.courseId !== n.courseId)
          throw Error('知识点出处不存在或课程不匹配')
      }
    const existing = await db.nodes.toArray(),
      existingEdges = await db.edges.toArray()
    const allNodes = new Map(existing.map((n) => [n.id, n]))
    draft.nodes.forEach((n) => allNodes.set(n.id, n))
    const allEdges = new Map(existingEdges.map((e) => [e.id, e]))
    draft.edges.forEach((e) => allEdges.set(e.id, e))
    validateGraph([...allNodes.values()], [...allEdges.values()])
    const newNodes = draft.nodes.filter((n) => !existing.some((old) => old.id === n.id))
    await db.nodes.bulkPut(draft.nodes)
    if (draft.edges.length) await db.edges.bulkPut(draft.edges)
    for (const n of draft.nodes)
      if (!(await db.mastery.get([DEMO_USER_ID, n.id]))) await db.mastery.add(prior(n.id))
    // Historical question text is immutable; only new nodes create new source questions.
    if (newNodes.length) await db.items.bulkAdd(makePracticeItems(newNodes))
    await withEvent(
      {
        userId: DEMO_USER_ID,
        type: 'graph_built',
        payload: {
          nodes: draft.nodes,
          edges: draft.edges,
          method: draft.method ?? 'manual',
          newNodeCount: newNodes.length,
        },
      },
      async () => undefined,
    )
  })
}
export interface AttemptInput {
  submissionId: string
  itemId: string
  answer: string
  selfRated?: boolean
  confidence: number
  mode: AttemptMode
  latencyMs: number
  probeFor?: string
}
export async function recordAttempt(input: AttemptInput): Promise<Attempt> {
  return db.transaction('rw', db.tables, async () => {
    const duplicate = await db.attempts.get(input.submissionId)
    if (duplicate) return duplicate
    const item = await db.items.get(input.itemId)
    if (!item || item.verified !== 'verified') throw Error('题目尚未验证，不能用于练习')
    if (!input.answer.trim()) throw Error('请先作答')
    if (
      !Number.isFinite(input.confidence) ||
      input.confidence < 0 ||
      input.confidence > 1 ||
      !Number.isFinite(input.latencyMs) ||
      input.latencyMs < 0
    )
      throw Error('作答时间或信心无效')
    const scoring = item.scoring ?? 'exact'
    if (scoring === 'self' && typeof input.selfRated !== 'boolean')
      throw Error('请对照出处完成自评')
    const correct =
      scoring === 'self'
        ? input.selfRated === true
        : normalizeAnswer(input.answer) === normalizeAnswer(item.answer)
    const ts = Date.now(),
      attempt: Attempt = {
        id: input.submissionId,
        userId: DEMO_USER_ID,
        itemId: item.id,
        answer: input.answer,
        correct,
        latencyMs: input.latencyMs,
        confidence: input.confidence,
        mode: input.mode,
        ts,
      }
    const changes: { before: Mastery; after: Mastery; name: string }[] = []
    for (const nodeId of item.nodeIds) {
      const node = await db.nodes.get(nodeId)
      if (!node) throw Error('题目关联知识点不存在')
      const before = (await db.mastery.get([DEMO_USER_ID, nodeId])) ?? prior(nodeId)
      const beta = updateBeta(Math.max(1, before.alpha), Math.max(1, before.beta), correct ? 1 : 0)
      const stability = correct ? Math.min(30, Math.max(1, before.stability) * 1.5) : 1
      const after: Mastery = {
        ...before,
        ...beta,
        theta: updateTheta(
          thetaAtSnapshot(before, ts),
          item.difficulty - 3,
          correct ? 1 : 0,
          input.mode,
        ),
        evidenceN: before.evidenceN + 1,
        lastSeen: ts,
        nextReview: ts + stability * MS_PER_DAY,
        stability,
      }
      changes.push({ before, after, name: node.name })
      await db.mastery.put(after)
    }
    await db.attempts.add(attempt)
    if (input.probeFor) {
      const d = await db.diagnoses.get(input.probeFor)
      if (!d) throw Error('待验证诊断不存在')
      await db.diagnoses.put({ ...d, probedByItemId: item.id, probeAttemptId: attempt.id })
    }
    await withEvent(
      {
        userId: DEMO_USER_ID,
        type: 'attempt_recorded',
        ts,
        payload: { attempt, item, changes, scoring, probeFor: input.probeFor },
      },
      async () => undefined,
    )
    if (!correct)
      await diagnoseMiss(
        attempt,
        item,
        changes.map((c) => c.before),
      )
    return attempt
  })
}
async function diagnoseMiss(attempt: Attempt, item: Item, before: Mastery[]) {
  const edges = await db.edges.toArray(),
    records = await db.mastery.where('userId').equals(DEMO_USER_ID).toArray()
  const prereqs = edges
    .filter((e) => e.type === 'prerequisite' && item.nodeIds.includes(e.dst))
    .map((e) => e.src)
  const weak = prereqs.filter((id) =>
    records.some((m) => m.nodeId === id && m.evidenceN > 0 && thetaAtSnapshot(m, attempt.ts) < 0.5),
  )
  const forgotten = before.some(
    (m) => m.evidenceN > 0 && m.theta > 0 && m.nextReview > 0 && m.nextReview < attempt.ts,
  )
  const errorType = weak.length
    ? '先修薄弱（规则假设）'
    : forgotten
      ? '间隔遗忘（规则假设）'
      : '证据不足：需要补充测验'
  const diagnosis: Diagnosis = {
    id: `diagnosis-${attempt.id}`,
    attemptId: attempt.id,
    errorType,
    hypothesisRank: 1,
    confidence: 0,
    confirmed: false,
    evidence: weak.length
      ? '已有先修作答记录且掌握估计低于阈值'
      : forgotten
        ? '曾有正向掌握证据，且已超过复习日期'
        : '单次错误不能区分知识缺口、混淆与粗心',
    probeNodeId: weak[0] ?? item.nodeIds[0],
  }
  await db.diagnoses.put(diagnosis)
  await withEvent(
    { userId: DEMO_USER_ID, type: 'diagnosis_created', payload: { diagnosis, calibrated: false } },
    async () => undefined,
  )
}
export async function generatePlan(dailyMinutes: number, examDate: number): Promise<Plan> {
  const now = Date.now()
  if (
    !Number.isInteger(dailyMinutes) ||
    dailyMinutes < 5 ||
    dailyMinutes > 600 ||
    !Number.isFinite(examDate) ||
    examDate <= now ||
    examDate > now + 366 * MS_PER_DAY
  )
    throw Error('请输入 5–600 分钟，目标日期须在未来一年内')
  return db.transaction('rw', db.tables, async () => {
    const [records, nodes, edges] = await Promise.all([
      db.mastery.where('userId').equals(DEMO_USER_ID).toArray(),
      db.nodes.where('courseId').equals(COURSE_ID).toArray(),
      db.edges.where('courseId').equals(COURSE_ID).toArray(),
    ])
    if (!nodes.length) throw Error('请先构建知识图谱')
    const thetas = Object.fromEntries(
      nodes.map((n) => {
        const m = records.find((r) => r.nodeId === n.id) ?? prior(n.id)
        return [
          n.id,
          {
            theta: thetaAtSnapshot(m, now),
            lastSeen: now,
            alpha: Math.max(1, m.alpha),
            beta: Math.max(1, m.beta),
          },
        ]
      }),
    )
    const result = allocatePlan(thetas, examDate, dailyMinutes, {}, prerequisiteGraph(edges))
    if (!result.allocations.length) throw Error('当前先修约束无法分配学习时间，请检查图谱关系')
    const plan: Plan = {
      id: uuid(),
      courseId: COURSE_ID,
      userId: DEMO_USER_ID,
      date: new Date(examDate).toLocaleDateString('sv-SE'),
      createdAt: now,
      dailyMinutes,
      allocations: roundPlanMinutes(result.allocations).map((a) => ({
        ...a,
        activity: `复习 ${nodes.find((n) => n.id === a.nodeId)?.name}`,
      })),
      rationale: result.rationale.join('；'),
    }
    const previous = await db.plans.where('userId').equals(DEMO_USER_ID).toArray()
    for (const p of previous)
      if (p.courseId === COURSE_ID && !p.supersededBy)
        await db.plans.put({ ...p, supersededBy: plan.id })
    await db.plans.add(plan)
    await withEvent(
      { userId: DEMO_USER_ID, type: 'plan_written', payload: plan },
      async () => undefined,
    )
    return plan
  })
}
export function summarizeMastery(masteries: readonly Mastery[]) {
  return masteries.map((m) => ({
    nodeId: m.nodeId,
    interval: interval(Math.max(1, m.alpha), Math.max(1, m.beta)),
    evidenceN: m.evidenceN,
  }))
}
