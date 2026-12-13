// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  MS_PER_DAY,
  allocatePlan,
  mulberry32,
  pickItem,
  pickProbe,
  type HistoryEntry,
  type PlanTheta,
  type PickCandidate,
} from '../src/core'

const NOW = 1_700_000_000_000
const DAY = MS_PER_DAY

describe('mulberry32', () => {
  it('同 seed 序列确定且在 [0,1)', () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    for (let i = 0; i < 10; i++) {
      const value = a()
      expect(value).toBe(b())
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
  })

  it('不同 seed 序列不同', () => {
    const a = mulberry32(1)
    const c = mulberry32(2)
    expect(a()).not.toBe(c())
  })
})

describe('pickItem', () => {
  const candidates: PickCandidate[] = [
    { id: 'q1', nodeId: 'n1', difficulty: 0 },
    { id: 'q2', nodeId: 'n2', difficulty: 0 },
  ]

  it('空候选返回 null', () => {
    expect(pickItem([], { n1: 0 }, [])).toBeNull()
  })

  it('优先选答对率接近 65% 且需求大的题', () => {
    const thetas = { n1: 0.62, n2: 3 }
    expect(pickItem(candidates, thetas, [])?.id).toBe('q1')
    expect(pickItem(candidates, { n1: 3, n2: 0.62 }, [])?.id).toBe('q2')
  })

  it('排除同 variantOf 家族已出过的题', () => {
    const variantCandidates: PickCandidate[] = [
      { id: 'q1', nodeId: 'n1', difficulty: 0, variantOf: 'fam' },
      { id: 'q2', nodeId: 'n2', difficulty: 0 },
    ]
    expect(pickItem(variantCandidates, { n1: 0.62 }, [{ itemId: 'fam' }])?.id).toBe('q2')
    expect(
      pickItem(variantCandidates, { n1: 0.62 }, [{ itemId: 'other', variantOf: 'fam' }])?.id,
    ).toBe('q2')
    expect(pickItem(candidates, { n1: 0.62 }, [{ itemId: 'q1' }])?.id).toBe('q2')
  })

  it('家族全被排除时返回 null', () => {
    expect(pickItem(candidates, { n1: 0 }, [{ itemId: 'q1' }, { itemId: 'q2' }])).toBeNull()
  })

  it('novelty 按近期出现次数衰减（同节点兄弟题分数下降）', () => {
    const sameNode: PickCandidate[] = [
      { id: 'q3', nodeId: 'n1', difficulty: 0 },
      { id: 'q4', nodeId: 'n9', difficulty: 0 },
    ]
    const thetas = { n1: 0.62, n9: 0.62 }
    const history: HistoryEntry[] = [{ itemId: 'q1', nodeId: 'n1' }]
    expect(pickItem(sameNode, thetas, [])?.id).toBe('q3')
    expect(pickItem(sameNode, thetas, history)?.id).toBe('q4')
  })

  it('平分时用 seed 决胜且同 seed 结果确定', () => {
    const twins: PickCandidate[] = [
      { id: 'q1', nodeId: 'n1', difficulty: 0 },
      { id: 'q2', nodeId: 'n1', difficulty: 0 },
    ]
    const first = pickItem(twins, { n1: 0.62 }, [], 7)
    const second = pickItem(twins, { n1: 0.62 }, [], 7)
    expect(first?.id).toBe(second?.id)
    const ids = new Set([1, 2, 3, 4, 5].map((seed) => pickItem(twins, { n1: 0.62 }, [], seed)?.id))
    for (const id of ids) {
      expect(['q1', 'q2']).toContain(id)
    }
  })
})

describe('pickProbe（信息增益）', () => {
  it('两假设两题：选中区分度高的那道（性质测试）', () => {
    const hypotheses = [
      { id: 'h1', prior: 0.5 },
      { id: 'h2', prior: 0.5 },
    ]
    const discriminating = { id: 'probe-good', likelihood: { h1: 0.9, h2: 0.1 } }
    const uninformative = { id: 'probe-bad', likelihood: { h1: 0.5, h2: 0.5 } }
    expect(pickProbe(hypotheses, [uninformative, discriminating])?.id).toBe('probe-good')
    expect(pickProbe(hypotheses, [discriminating, uninformative])?.id).toBe('probe-good')
  })

  it('空输入返回 null', () => {
    expect(pickProbe([], [])).toBeNull()
    expect(pickProbe([{ id: 'h', prior: 1 }], [])).toBeNull()
    expect(pickProbe([], [{ id: 'p', likelihood: {} }])).toBeNull()
  })

  it('先验和不为 1 时内部归一化', () => {
    const hypotheses = [
      { id: 'h1', prior: 3 },
      { id: 'h2', prior: 1 },
    ]
    const result = pickProbe(hypotheses, [
      { id: 'p1', likelihood: { h1: 0.9, h2: 0.1 } },
      { id: 'p2', likelihood: { h1: 0.5, h2: 0.5 } },
    ])
    expect(result?.id).toBe('p1')
  })

  it('全零先验返回 null', () => {
    expect(
      pickProbe(
        [
          { id: 'h1', prior: 0 },
          { id: 'h2', prior: 0 },
        ],
        [{ id: 'p', likelihood: { h1: 0.9, h2: 0.1 } }],
      ),
    ).toBeNull()
  })

  it('likelihood 缺失假设按 0.5 处理（无区分）', () => {
    const hypotheses = [
      { id: 'h1', prior: 0.5 },
      { id: 'h2', prior: 0.5 },
    ]
    const result = pickProbe(hypotheses, [
      { id: 'p1', likelihood: { h1: 0.9, h2: 0.1 } },
      { id: 'p2', likelihood: { h1: 0.9 } },
    ])
    expect(result?.id).toBe('p1')
  })

  it('信息增益相同时按 id 字典序决胜', () => {
    const hypotheses = [
      { id: 'h1', prior: 0.5 },
      { id: 'h2', prior: 0.5 },
    ]
    const result = pickProbe(hypotheses, [
      { id: 'b', likelihood: { h1: 0.9, h2: 0.1 } },
      { id: 'a', likelihood: { h1: 0.9, h2: 0.1 } },
    ])
    expect(result?.id).toBe('a')
  })
})

describe('allocatePlan', () => {
  const planTheta = (theta: number, alpha = 4, beta = 4): PlanTheta => ({
    theta,
    lastSeen: NOW,
    alpha,
    beta,
  })

  it('hours 之和等于总时长（守恒，误差 < 1e-6）（性质测试）', () => {
    const thetas = {
      n1: planTheta(0),
      n2: planTheta(1),
      n3: planTheta(2),
      n4: planTheta(-1),
    }
    const examDate = NOW + 10 * DAY
    const { allocations, rationale } = allocatePlan(thetas, examDate, 60, {}, {})
    const total = 60 * 10
    const sum = allocations.reduce((sum, a) => sum + a.minutes, 0)
    expect(Math.abs(sum - total)).toBeLessThan(1e-6)
    expect(rationale.length).toBeGreaterThan(0)
  })

  it('总时长 = 每日分钟 × 距考试天数（至少 1 天）', () => {
    const thetas = { n1: planTheta(0), n2: planTheta(1) }
    const { allocations } = allocatePlan(thetas, NOW + 3 * DAY, 100, {}, {})
    expect(allocations.reduce((sum, a) => sum + a.minutes, 0)).toBeCloseTo(300, 6)
    const sameDay = allocatePlan(thetas, NOW, 100, {}, {})
    expect(sameDay.allocations.reduce((sum, a) => sum + a.minutes, 0)).toBeCloseTo(100, 6)
  })

  it('单节点时长不超过总时长的 40%（水填重分配）', () => {
    const thetas = { n1: planTheta(-5), n2: planTheta(2), n3: planTheta(2) }
    const total = 60 * 10
    const { allocations } = allocatePlan(thetas, NOW + 10 * DAY, 60, {}, {})
    const n1 = allocations.find((a) => a.nodeId === 'n1')
    expect(n1?.minutes).toBeLessThanOrEqual(0.4 * total + 1e-6)
    expect(allocations.reduce((sum, a) => sum + a.minutes, 0)).toBeCloseTo(total, 6)
  })

  it('被 blocked 的节点把时长转给未达标前修', () => {
    const graph = { c: ['b'], b: ['a'] }
    const thetas = {
      a: planTheta(-2),
      b: planTheta(2),
      c: planTheta(2),
    }
    const { allocations, rationale } = allocatePlan(thetas, NOW + 10 * DAY, 60, {}, graph)
    const ids = allocations.map((a) => a.nodeId)
    expect(ids).toContain('a')
    expect(ids).not.toContain('b')
    expect(ids).not.toContain('c')
    expect(rationale.some((line) => line.includes('b 被先修卡住'))).toBe(true)
    expect(allocations.reduce((sum, a) => sum + a.minutes, 0)).toBeCloseTo(600, 6)
  })

  it('blocked 节点无可转移前修时不分配并写明理由', () => {
    const graph = { c: ['b'], b: ['a'] }
    const thetas = { a: planTheta(-2), b: planTheta(2), c: planTheta(2) }
    const { allocations, rationale } = allocatePlan(thetas, NOW + 10 * DAY, 60, {}, graph)
    expect(allocations.map((a) => a.nodeId)).toEqual(['a'])
    expect(
      rationale.some((line) => line.includes('c 被先修卡住且无可转移的未达标前修')),
    ).toBe(true)
  })

  it('考试权重 wExam 参与优先级', () => {
    const thetas = { n1: planTheta(0), n2: planTheta(0), n3: planTheta(0) }
    const { allocations } = allocatePlan(
      thetas,
      NOW + 10 * DAY,
      60,
      { n1: 9, n2: 1, n3: 1 },
      {},
    )
    const n1 = allocations.find((a) => a.nodeId === 'n1')
    const n2 = allocations.find((a) => a.nodeId === 'n2')
    expect(n1?.minutes).toBeCloseTo(240, 6)
    expect(n2?.minutes).toBeCloseTo(180, 6)
    expect(n1?.minutes).toBeGreaterThan(n2?.minutes ?? 0)
  })

  it('优先级全零时均分', () => {
    const thetas = { n1: planTheta(10), n2: planTheta(10) }
    const { allocations } = allocatePlan(thetas, NOW + 10 * DAY, 60, {}, {})
    expect(allocations.find((a) => a.nodeId === 'n1')?.minutes).toBeCloseTo(300, 6)
    expect(allocations.find((a) => a.nodeId === 'n2')?.minutes).toBeCloseTo(300, 6)
  })

  it('无掌握度记录返回空计划', () => {
    const { allocations, rationale } = allocatePlan({}, NOW + 10 * DAY, 60, {}, {})
    expect(allocations).toEqual([])
    expect(rationale[0]).toContain('无法生成计划')
  })
})