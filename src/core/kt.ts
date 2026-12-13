/**
 * 知识追踪（KT）核心：Rasch 型对数几率掌握度模型。
 *
 * 本模块为纯函数库：不做任何 IO，入参出参全部为可序列化数据。
 * 时间约定：所有时间戳（lastSeen / now / examDate）一律为毫秒时间戳，
 * 模块内部统一换算为天。
 */

/** 一天的毫秒数（时间戳换算基准）。 */
export const MS_PER_DAY = 86_400_000

/** 初始掌握度（对数几率尺度原点）：对中等难度（b=0）题目答对率恰为 50%。 */
export const PRIOR = 0

/**
 * 先修达标阈值（对数几率尺度）。
 * 取值理由：0.5 对应中等难度题约 62% 答对率，是"前修已巩固到可支撑下游学习"
 * 的最低门槛；初始 PRIOR=0 低于该值，保证冷启动时下游节点被门控、
 * 学习时长回流到无前修的根节点。
 */
export const TAU_B = 0.5

/**
 * 未达标前修的平均缺口对有效掌握度的折扣系数。
 * 取值理由：缺口以对数几率尺度直接折扣，0.5 表示"前修平均每差 1 个 logits，
 * 有效掌握度打 5 折"，在"完全卡死"（1.0）与"几乎无影响"（0.1）之间取中。
 */
export const LAMBDA = 0.5

/**
 * 基础记忆半衰期（天）。
 * 取值理由：间隔重复研究中未巩固记忆的半衰期约 1 天量级；取 2 使 θ=0（未掌握）
 * 时 τ = 2×0.5 = 1 天，θ=1.5（较熟练）时 τ = 4 天，掌握越好忘得越慢。
 */
export const BASE_HALFLIFE = 2

/**
 * 各作答场景的学习率 K：
 * 诊断最低（探底要稳）、练习最高（学习主场景）、复习居中、
 * 后测最低（防止考核结果反过来大幅改写掌握度）。
 */
export const LEARNING_RATES = {
  diagnostic: 0.15,
  practice: 0.3,
  review: 0.2,
  posttest: 0.1,
} as const

export type AttemptMode = keyof typeof LEARNING_RATES

export interface ThetaSnapshot {
  theta: number
  lastSeen: number
}

/** 先修邻接表：graph[dst] = dst 的直接前修节点列表（纯数据，core 不查库）。 */
export type PrereqGraph = Readonly<Record<string, readonly string[]>>

export function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x))
}

/**
 * 作答更新。
 *
 * 数学形式：p = 1 / (1 + e^(-(θ - b)))，θ' = θ + K[mode] · (y - p)。
 * 直觉：模型先预测答对概率 p，答对（y=1）就朝"更掌握"方向修正 (1-p)·K，
 * 答错（y=0）就朝"更不足"方向修正 p·K——越意外的事件修正量越大。
 */
export function updateTheta(theta: number, b: number, y: 0 | 1, mode: AttemptMode): number {
  const p = sigmoid(theta - b)
  return theta + LEARNING_RATES[mode] * (y - p)
}

/**
 * 遗忘衰减（惰性现算，不落库）。
 *
 * 数学形式：θAt = PRIOR + (θ - PRIOR) · e^(-Δt / τ)，τ = BASE_HALFLIFE · max(0.5 + θ, 0.25)。
 * 直觉：掌握度随时间向先验收敛，掌握越好（θ 越高）遗忘越慢；
 * τ 下限 0.25·BASE_HALFLIFE 防止 θ 很低时出现负时间常数而发散。
 */
export function thetaAt(theta: number, dtDays: number): number {
  const tau = BASE_HALFLIFE * Math.max(0.5 + theta, 0.25)
  return PRIOR + (theta - PRIOR) * Math.exp(-Math.max(dtDays, 0) / tau)
}

/** 按毫秒时间戳换算的惰性衰减：dt = (now - lastSeen) / MS_PER_DAY。 */
export function thetaAtSnapshot(snapshot: ThetaSnapshot, now: number): number {
  return thetaAt(snapshot.theta, (now - snapshot.lastSeen) / MS_PER_DAY)
}

/** 沿 prerequisite 边收集 nodeId 的全部先修（传递闭包，不含自身；对环安全）。 */
export function prerequisiteClosure(nodeId: string, graph: PrereqGraph): string[] {
  const visited = new Set<string>()
  const queue = [...(graph[nodeId] ?? [])]
  while (queue.length) {
    const current = queue.shift()
    if (current === undefined || current === nodeId || visited.has(current)) continue
    visited.add(current)
    queue.push(...(graph[current] ?? []))
  }
  return [...visited]
}

/** 前修在 now 时刻的衰减掌握度；无记录视为 PRIOR（从未学过）。 */
function prereqThetaAt(
  nodeId: string,
  thetas: Readonly<Record<string, ThetaSnapshot>>,
  now: number,
): number {
  const snapshot = thetas[nodeId]
  return snapshot ? thetaAtSnapshot(snapshot, now) : PRIOR
}

/**
 * 有效掌握度：θEff = θAt(自身) - LAMBDA · mean(未达标前修的缺口)。
 * 缺口 = max(0, TAU_B - θAt(前修))，只对未达标前修取平均；
 * 无未达标前修时 θEff = θAt(自身)。
 */
export function effectiveTheta(
  nodeId: string,
  thetas: Readonly<Record<string, ThetaSnapshot>>,
  now: number,
  graph: PrereqGraph,
): number {
  const own = thetas[nodeId] ? thetaAtSnapshot(thetas[nodeId], now) : PRIOR
  const gaps = prerequisiteClosure(nodeId, graph)
    .map((prereq) => Math.max(0, TAU_B - prereqThetaAt(prereq, thetas, now)))
    .filter((gap) => gap > 0)
  if (!gaps.length) return own
  return own - LAMBDA * (gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length)
}

/**
 * 先修门控：沿 prerequisite 传递闭包判断，任一先修在 now 时刻的衰减掌握度
 * 低于 TAU_B（含从未学过，视为 PRIOR）即视为被卡。
 */
export function isBlocked(
  nodeId: string,
  thetas: Readonly<Record<string, ThetaSnapshot>>,
  now: number,
  graph: PrereqGraph,
): boolean {
  return prerequisiteClosure(nodeId, graph).some(
    (prereq) => prereqThetaAt(prereq, thetas, now) < TAU_B,
  )
}

/** Beta 后验更新：答对计入 alpha，答错计入 beta（先验 Beta(1,1)）。 */
export function updateBeta(
  alpha: number,
  beta: number,
  y: 0 | 1,
): { alpha: number; beta: number } {
  return y === 1 ? { alpha: alpha + 1, beta } : { alpha, beta: beta + 1 }
}

/** 累计证据量：从 Beta(1,1) 先验出发的作答次数。 */
export function evidenceN(alpha: number, beta: number): number {
  return alpha + beta - 2
}

/** Lanczos 近似 ln Γ(x)。 */
function logGamma(x: number): number {
  const coefficients = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ]
  if (x < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x)
  }
  const z = x - 1
  let acc = coefficients[0]
  const t = z + 7.5
  for (let i = 1; i < 9; i++) acc += coefficients[i] / (z + i)
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(acc)
}

/** 正则化不完全 Beta 函数 I_x(a,b) 的连分数（Numerical Recipes betacf）。 */
function betaContinuedFraction(a: number, b: number, x: number): number {
  const tiny = 1e-30
  const qab = a + b
  const qap = a + 1
  const qam = a - 1
  let c = 1
  let d = 1 - (qab * x) / qap
  /* v8 ignore next 3 */
  if (Math.abs(d) < tiny) d = tiny
  d = 1 / d
  let h = d
  for (let m = 1; m <= 100; m++) {
    const m2 = 2 * m
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2))
    d = 1 + aa * d
    /* v8 ignore next */
    if (Math.abs(d) < tiny) d = tiny
    c = 1 + aa / c
    /* v8 ignore next */
    if (Math.abs(c) < tiny) c = tiny
    d = 1 / d
    h *= d * c
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2))
    d = 1 + aa * d
    /* v8 ignore next */
    if (Math.abs(d) < tiny) d = tiny
    c = 1 + aa / c
    /* v8 ignore next */
    if (Math.abs(c) < tiny) c = tiny
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < 3e-12) break
  }
  return h
}

/** 正则化不完全 Beta 函数 I_x(a,b) = P(X ≤ x)，X ~ Beta(a,b)。 */
export function betaCdf(x: number, a: number, b: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const front =
    Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x))
  if (x >= (a + 1) / (a + b + 2)) return 1 - (front / b) * betaContinuedFraction(b, a, 1 - x)
  return (front / a) * betaContinuedFraction(a, b, x)
}

/** Beta(a,b) 的 p 分位数（二分求逆，精度约 1e-12）。 */
function betaQuantile(p: number, a: number, b: number): number {
  let lo = 0
  let hi = 1
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (betaCdf(mid, a, b) < p) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * Beta(α, β) 中心置信区间（默认 90%）。
 *
 * 数学形式：[ I⁻¹((1-c)/2; α, β), I⁻¹(1-(1-c)/2; α, β) ]，
 * I⁻¹ 为正则化不完全 Beta 函数的逆（分位数函数）。
 * 直觉：证据越多（evidenceN 越大）区间越窄；对外只允许展示该区间，
 * 禁止只给点估计——低证据时区间宽本身就是"还不确定"的诚实表达。
 */
export function interval(alpha: number, beta: number, confidence = 0.9): [number, number] {
  if (alpha <= 0 || beta <= 0) throw new Error('Beta 参数必须为正')
  if (confidence <= 0 || confidence >= 1) throw new Error('置信度必须在 (0,1) 内')
  const tail = (1 - confidence) / 2
  return [betaQuantile(tail, alpha, beta), betaQuantile(1 - tail, alpha, beta)]
}