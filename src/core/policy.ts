import {
  MS_PER_DAY,
  TAU_B,
  interval,
  isBlocked,
  sigmoid,
  thetaAtSnapshot,
  type PrereqGraph,
  type ThetaSnapshot,
} from './kt'
import { mulberry32 } from './utils'

/** 选题目标答对率：优先出"略有挑战但大概率能对"的题。 */
export const TARGET_CORRECT_RATE = 0.65
/** 目标答对率的高斯容差。 */
export const TARGET_SIGMA = 0.15
/** 三项评分权重（匹配 / 需求 / 新颖，和为 1）。 */
export const WEIGHT_MATCH = 0.6
export const WEIGHT_NEED = 0.3
export const WEIGHT_NOVELTY = 0.1
/** 单个知识点在计划中最多占用总时长的比例。 */
export const MAX_SHARE = 0.4

export interface PickCandidate {
  id: string
  nodeId: string
  difficulty: number
  variantOf?: string
}

export interface HistoryEntry {
  itemId: string
  variantOf?: string
  nodeId?: string
}

function gauss(x: number, mu: number, sigma: number): number {
  return Math.exp(-((x - mu) ** 2) / (2 * sigma ** 2))
}

function variantFamily(itemId: string, variantOf?: string): string {
  return variantOf ?? itemId
}

/**
 * 选题策略。
 *
 * score = 0.6·gauss(p, 0.65, 0.15) + 0.3·need + 0.1·novelty，其中
 * p = sigmoid(θEff - b)（thetas 须传入 effectiveTheta 的结果）、
 * need = 1 - θEff、novelty = 1/(1 + 近期出现次数)。
 * 排除同 variantOf 家族已出过的题；平分时用 mulberry32(seed) 决胜。
 */
export function pickItem(
  candidates: readonly PickCandidate[],
  thetas: Readonly<Record<string, number>>,
  history: readonly HistoryEntry[],
  seed = 0,
): PickCandidate | null {
  const usedFamilies = new Set<string>()
  for (const entry of history) usedFamilies.add(variantFamily(entry.itemId, entry.variantOf))
  const eligible = candidates.filter(
    (candidate) => !usedFamilies.has(variantFamily(candidate.id, candidate.variantOf)),
  )
  if (!eligible.length) return null

  const nodeCounts = new Map<string, number>()
  const itemCounts = new Map<string, number>()
  for (const entry of history) {
    itemCounts.set(entry.itemId, (itemCounts.get(entry.itemId) ?? 0) + 1)
    if (entry.nodeId) {
      nodeCounts.set(entry.nodeId, (nodeCounts.get(entry.nodeId) ?? 0) + 1)
    }
  }

  const scored = eligible.map((candidate) => {
    const thetaEff = thetas[candidate.nodeId] ?? 0
    const p = sigmoid(thetaEff - candidate.difficulty)
    const need = 1 - thetaEff
    const recentCount = nodeCounts.get(candidate.nodeId) ?? itemCounts.get(candidate.id) ?? 0
    const novelty = 1 / (1 + recentCount)
    const match = gauss(p, TARGET_CORRECT_RATE, TARGET_SIGMA)
    return {
      candidate,
      score: WEIGHT_MATCH * match + WEIGHT_NEED * need + WEIGHT_NOVELTY * novelty,
    }
  })

  const best = Math.max(...scored.map((entry) => entry.score))
  const ties = scored.filter((entry) => Math.abs(entry.score - best) < 1e-12)
  const rng = mulberry32(seed)
  return ties[Math.floor(rng() * ties.length)].candidate
}

export interface Hypothesis {
  id: string
  prior: number
}

export interface ProbeCandidate {
  id: string
  /** P(y=1 | hypothesis)：该假设成立时答对此题的概率；缺失视为 0.5（无区分）。 */
  likelihood: Readonly<Record<string, number>>
}

/** 归一化权重的香农熵（nats）。 */
function entropy(weights: readonly number[]): number {
  const total = weights.reduce((sum, w) => sum + w, 0)
  if (total <= 0) return 0
  return -weights.reduce((sum, w) => sum + (w > 0 ? (w / total) * Math.log(w / total) : 0), 0)
}

/**
 * 探针选择（信息增益）。
 *
 * 数学形式：IG(i) = H(π) - Σ_{y∈{0,1}} P_i(y)·H(π|y)，
 * 其中 P_i(y) = Σ_h π_h·P_i(y|h)，π_h|y ∝ π_h·P_i(y|h)，H 为香农熵（nats）。
 * 直觉：选那道"无论答对答错都能最大幅收窄假设不确定性"的题；
 * 完全区分的探题期望后验熵趋近 0，无区分的探题信息增益为 0。
 */
export function pickProbe(
  hypotheses: readonly Hypothesis[],
  candidates: readonly ProbeCandidate[],
): ProbeCandidate | null {
  if (!hypotheses.length || !candidates.length) return null
  const total = hypotheses.reduce((sum, h) => sum + h.prior, 0)
  if (total <= 0) return null
  const priors = hypotheses.map((h) => Math.max(h.prior, 0) / total)
  const base = entropy(priors)
  let best: { candidate: ProbeCandidate; gain: number } | null = null
  for (const candidate of candidates) {
    const yesWeights = hypotheses.map((h, i) => priors[i] * (candidate.likelihood[h.id] ?? 0.5))
    const noWeights = hypotheses.map(
      (h, i) => priors[i] * (1 - (candidate.likelihood[h.id] ?? 0.5)),
    )
    const pYes = yesWeights.reduce((sum, w) => sum + w, 0)
    const pNo = noWeights.reduce((sum, w) => sum + w, 0)
    const gain = base - (pYes * entropy(yesWeights) + pNo * entropy(noWeights))
    if (
      !best ||
      gain > best.gain + 1e-12 ||
      (Math.abs(gain - best.gain) <= 1e-12 && candidate.id < best.candidate.id)
    ) {
      best = { candidate, gain }
    }
  }
  return best?.candidate ?? null
}

export interface PlanTheta {
  theta: number
  lastSeen: number
  alpha: number
  beta: number
}

export interface PlanAllocation {
  nodeId: string
  minutes: number
}

export interface PlanResult {
  allocations: PlanAllocation[]
  rationale: string[]
}

/**
 * 考前时长分配。
 *
 * priority = (1 - θAt(examDate)) · wExam · confidence，confidence 取 Beta 90%
 * 区间下界（证据少时不敢多要时长的保守估计），负值截断为 0；
 * 被 blocked 的节点把优先级转给其未达标的直接前修（仅未 blocked 的）；
 * 单节点上限 MAX_SHARE·total，水填重分配保证总时长守恒。
 */
export function allocatePlan(
  thetas: Readonly<Record<string, PlanTheta>>,
  examDate: number,
  dailyMinutes: number,
  weights: Readonly<Record<string, number>>,
  graph: PrereqGraph,
): PlanResult {
  const nodeIds = Object.keys(thetas)
  const rationale: string[] = []
  if (!nodeIds.length) {
    return { allocations: [], rationale: ['没有任何掌握度记录，无法生成计划'] }
  }

  const now = Math.max(...nodeIds.map((id) => thetas[id].lastSeen))
  const daysUntil = Math.max(1, Math.ceil((examDate - now) / MS_PER_DAY))
  const total = dailyMinutes * daysUntil
  rationale.push(`距考试 ${daysUntil} 天 × 每日 ${dailyMinutes} 分钟 = 总时长 ${total} 分钟`)

  const snapshots: Record<string, ThetaSnapshot> = {}
  for (const id of nodeIds) {
    snapshots[id] = { theta: thetas[id].theta, lastSeen: thetas[id].lastSeen }
  }

  const priority = new Map<string, number>()
  for (const id of nodeIds) {
    const thetaExam = thetaAtSnapshot(snapshots[id], examDate)
    const confidence = interval(thetas[id].alpha, thetas[id].beta)[0]
    const wExam = weights[id] ?? 1
    priority.set(id, Math.max(0, (1 - thetaExam) * wExam * confidence))
  }

  const blocked = new Set(nodeIds.filter((id) => isBlocked(id, snapshots, now, graph)))
  for (const id of blocked) {
    const unmet = (graph[id] ?? []).filter(
      (prereq) =>
        thetas[prereq] !== undefined &&
        !blocked.has(prereq) &&
        thetaAtSnapshot(snapshots[prereq], now) < TAU_B,
    )
    if (unmet.length) {
      const share = (priority.get(id) ?? 0) / unmet.length
      for (const prereq of unmet) {
        priority.set(prereq, (priority.get(prereq) ?? 0) + share)
      }
      priority.set(id, 0)
      rationale.push(`${id} 被先修卡住，其优先级转给未达标前修：${unmet.join('、')}`)
    } else {
      priority.set(id, 0)
      rationale.push(`${id} 被先修卡住且无可转移的未达标前修，本次不分配时长`)
    }
  }

  const pool = nodeIds.filter((id) => !blocked.has(id))
  const cap = MAX_SHARE * total
  const minutes = new Map<string, number>()
  let remaining = total
  let unfixed = pool.map((id) => ({ id, priority: priority.get(id) ?? 0 }))

  while (unfixed.length && remaining > 1e-9) {
    const sumPriority = unfixed.reduce((sum, entry) => sum + entry.priority, 0)
    if (sumPriority <= 0) {
      const share = remaining / unfixed.length
      for (const entry of unfixed) {
        minutes.set(entry.id, (minutes.get(entry.id) ?? 0) + share)
      }
      remaining = 0
      rationale.push('所有可用节点优先级为 0，剩余时长均分')
      break
    }
    const shares = new Map(
      unfixed.map((entry) => [entry.id, (remaining * entry.priority) / sumPriority]),
    )
    const over = unfixed.filter((entry) => (shares.get(entry.id) ?? 0) > cap)
    if (!over.length) {
      for (const entry of unfixed) {
        minutes.set(entry.id, (minutes.get(entry.id) ?? 0) + (shares.get(entry.id) ?? 0))
      }
      remaining = 0
      break
    }
    for (const entry of over) {
      minutes.set(entry.id, cap)
      remaining -= cap
      rationale.push(`${entry.id} 触达单节点上限（${cap.toFixed(1)} 分钟），超出部分重新分配`)
    }
    unfixed = unfixed.filter((entry) => !over.some((o) => o.id === entry.id))
  }

  if (remaining > 1e-9 && minutes.size) {
    const share = remaining / minutes.size
    for (const id of minutes.keys()) {
      minutes.set(id, (minutes.get(id) ?? 0) + share)
    }
    remaining = 0
    rationale.push('所有节点均已触上限，剩余时长突破上限均分')
  }

  const allocations = [...minutes.entries()]
    .filter(([, m]) => m > 1e-9)
    .map(([nodeId, m]) => ({ nodeId, minutes: m }))
    .sort((a, b) => b.minutes - a.minutes)
  rationale.push(`共 ${allocations.length} 个知识点参与分配`)
  return { allocations, rationale }
}

/** Round allocations to whole minutes while preserving their rounded total. */
export function roundPlanMinutes(allocations: readonly PlanAllocation[]): PlanAllocation[] {
  const rounded = allocations.map((a) => ({ ...a, minutes: Math.floor(a.minutes) }))
  const total = Math.round(allocations.reduce((sum, a) => sum + a.minutes, 0))
  const remaining = total - rounded.reduce((sum, a) => sum + a.minutes, 0)
  const order = allocations
    .map((a, index) => ({ index, remainder: a.minutes - Math.floor(a.minutes) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index)
  for (const entry of order.slice(0, remaining)) rounded[entry.index].minutes += 1
  return rounded.filter((a) => a.minutes > 0)
}
