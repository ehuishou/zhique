export interface AssessItem {
  kind: 'choice' | 'blank'
  stem: string
  options: string[]
  answer: string
  difficulty: number
  nodeIds: string[]
}

/** 难度均值容差、难度标准差容差与知识点覆盖 Jaccard 下限（等值判定的工程阈值）。 */
export const DIFFICULTY_MEAN_TOLERANCE = 0.5
export const DIFFICULTY_STD_TOLERANCE = 0.5
export const COVERAGE_JACCARD_MIN = 0.8

const normalize = (text: string): string => text.replace(/\s+/g, '')

/** 提取文本中"数字 + 紧随单位"的量纲（如 10ms、3天、1NF）。 */
function extractUnits(text: string): string[] {
  return [...text.matchAll(/(\d+(?:\.\d+)?)\s*([^\s\d]+)/g)].map((m) => m[2])
}

const mean = (xs: readonly number[]): number =>
  xs.length ? xs.reduce((sum, x) => sum + x, 0) / xs.length : 0

const std = (xs: readonly number[]): number => {
  if (xs.length < 2) return 0
  const m = mean(xs)
  return Math.sqrt(xs.reduce((sum, x) => sum + (x - m) ** 2, 0) / (xs.length - 1))
}

/**
 * 题目自检（启发式）：
 * - 选项互斥：选择题选项去空白后两两不同；
 * - 答案唯一：选择题答案恰好匹配一个选项，填空题答案非空；
 * - 题干不泄露答案：答案文本（长度 ≥ 2，避免单字误报）出现在题干中视为泄露；
 * - 数值题量纲一致：选择题各选项提取到的单位集合须一致。
 * 返回问题列表；空数组表示通过。
 */
export function validateItem(item: AssessItem): string[] {
  const issues: string[] = []
  if (!item.stem.trim()) issues.push('题干为空')
  if (!item.nodeIds.length) issues.push('未关联知识点')
  if (item.kind === 'choice') {
    if (item.options.length < 2) issues.push('选择题至少需要两个选项')
    const seen = new Set<string>()
    for (const option of item.options) {
      const key = normalize(option)
      if (key && seen.has(key)) issues.push(`选项重复：${option}`)
      seen.add(key)
    }
    const matches = item.options.filter((option) => normalize(option) === normalize(item.answer))
    if (!matches.length) issues.push('答案不在选项中')
    if (matches.length > 1) issues.push('答案与多个选项匹配')
    const units = item.options.flatMap((option) => extractUnits(option))
    const unitSet = [...new Set(units)]
    if (units.length >= 2 && unitSet.length > 1) {
      issues.push(`选项数值量纲可能不一致：${unitSet.join(' / ')}`)
    }
  } else if (!item.answer.trim()) {
    issues.push('填空题答案为空')
  }
  const answer = item.answer.trim()
  if (answer.length >= 2 && item.stem.includes(answer)) {
    issues.push('题干可能泄露答案')
  }
  return issues
}

export interface EquivalenceResult {
  equivalent: boolean
  reasons: string[]
}

/**
 * 前后测等值判定：比较两组题的难度分布（均值差、标准差差）
 * 与知识点覆盖（Jaccard 相似度），逐项给出理由。
 */
export function prePostEquivalence(
  pre: readonly AssessItem[],
  post: readonly AssessItem[],
): EquivalenceResult {
  const reasons: string[] = []
  const preDiff = pre.map((item) => item.difficulty)
  const postDiff = post.map((item) => item.difficulty)
  const meanDiff = Math.abs(mean(preDiff) - mean(postDiff))
  const stdDiff = Math.abs(std(preDiff) - std(postDiff))
  const okMean = meanDiff <= DIFFICULTY_MEAN_TOLERANCE
  const okStd = stdDiff <= DIFFICULTY_STD_TOLERANCE
  reasons.push(
    `难度均值差 ${meanDiff.toFixed(3)}（容差 ${DIFFICULTY_MEAN_TOLERANCE}）${okMean ? '通过' : '未通过'}`,
  )
  reasons.push(
    `难度标准差差 ${stdDiff.toFixed(3)}（容差 ${DIFFICULTY_STD_TOLERANCE}）${okStd ? '通过' : '未通过'}`,
  )
  const preNodes = new Set(pre.flatMap((item) => item.nodeIds))
  const postNodes = new Set(post.flatMap((item) => item.nodeIds))
  const intersection = [...preNodes].filter((node) => postNodes.has(node)).length
  const union = new Set([...preNodes, ...postNodes]).size
  const jaccard = union ? intersection / union : 1
  const okCoverage = jaccard >= COVERAGE_JACCARD_MIN
  reasons.push(
    `知识点覆盖 Jaccard ${jaccard.toFixed(3)}（下限 ${COVERAGE_JACCARD_MIN}）${okCoverage ? '通过' : '未通过'}`,
  )
  const nonEmpty = pre.length > 0 && post.length > 0
  if (!nonEmpty) reasons.push('两组题目均不能为空')
  return { equivalent: okMean && okStd && okCoverage && nonEmpty, reasons }
}

export interface AttemptRecord {
  userId: string
  itemId: string
  correct: boolean
}

/** 正确率：correct 均值；无作答返回 0。 */
export function accuracy(attempts: readonly AttemptRecord[]): number {
  if (!attempts.length) return 0
  return attempts.filter((attempt) => attempt.correct).length / attempts.length
}

/**
 * 点二列区分度：对每道题 i，r_pb(i) = (M1 - M0)/S_t · sqrt(p·q)，
 * M1/M0 为答对/答错者的人均总分，S_t 为所有人总分的样本标准差，
 * p = n1/n，q = n0/n。无区分信息（单边为空或总分无方差）时返回 0。
 */
export function pointBiserial(attempts: readonly AttemptRecord[]): Record<string, number> {
  const itemIds = [...new Set(attempts.map((attempt) => attempt.itemId))]
  if (!itemIds.length) return {}
  const totals = new Map<string, number>()
  for (const attempt of attempts) {
    totals.set(attempt.userId, (totals.get(attempt.userId) ?? 0) + (attempt.correct ? 1 : 0))
  }
  const scores = [...totals.values()]
  const sd = std(scores)
  const result: Record<string, number> = {}
  for (const itemId of itemIds) {
    const yes = attempts
      .filter((attempt) => attempt.itemId === itemId && attempt.correct)
      .map((attempt) => totals.get(attempt.userId) ?? 0)
    const no = attempts
      .filter((attempt) => attempt.itemId === itemId && !attempt.correct)
      .map((attempt) => totals.get(attempt.userId) ?? 0)
    const n = yes.length + no.length
    if (!yes.length || !no.length || sd === 0) {
      result[itemId] = 0
      continue
    }
    const p = yes.length / n
    const q = no.length / n
    result[itemId] = ((mean(yes) - mean(no)) / sd) * Math.sqrt(p * q)
  }
  return result
}

/** 覆盖率：已作答覆盖的知识点数 / 全部知识点数；分母为 0 时返回 0。 */
export function coverage(
  answeredNodeIds: readonly string[],
  allNodeIds: readonly string[],
): number {
  if (!allNodeIds.length) return 0
  const all = new Set(allNodeIds)
  const hit = new Set(answeredNodeIds.filter((id) => all.has(id)))
  return hit.size / all.size
}