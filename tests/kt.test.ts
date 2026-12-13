// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  BASE_HALFLIFE,
  LAMBDA,
  LEARNING_RATES,
  MS_PER_DAY,
  PRIOR,
  TAU_B,
  betaCdf,
  effectiveTheta,
  evidenceN,
  interval,
  isBlocked,
  prerequisiteClosure,
  sigmoid,
  thetaAt,
  thetaAtSnapshot,
  updateBeta,
  updateTheta,
} from '../src/core/kt'

const NOW = 1_700_000_000_000
const snap = (theta: number, lastSeen = NOW) => ({ theta, lastSeen })

describe('常量', () => {
  it('模块常量按任务卡显式导出', () => {
    expect(PRIOR).toBe(0)
    expect(TAU_B).toBe(0.5)
    expect(LAMBDA).toBe(0.5)
    expect(BASE_HALFLIFE).toBe(2)
    expect(LEARNING_RATES).toEqual({
      diagnostic: 0.15,
      practice: 0.3,
      review: 0.2,
      posttest: 0.1,
    })
    expect(MS_PER_DAY).toBe(86_400_000)
  })
})

describe('updateTheta', () => {
  it('答对后 theta 单调不降（性质测试）', () => {
    for (const theta of [-3, -1, 0, 0.5, 1, 2.5]) {
      for (const b of [-2, 0, 1, 3]) {
        for (const mode of Object.keys(LEARNING_RATES) as (keyof typeof LEARNING_RATES)[]) {
          expect(updateTheta(theta, b, 1, mode)).toBeGreaterThanOrEqual(theta)
        }
      }
    }
  })

  it('答错后 theta 下降', () => {
    for (const mode of Object.keys(LEARNING_RATES) as (keyof typeof LEARNING_RATES)[]) {
      expect(updateTheta(2, 0, 0, mode)).toBeLessThan(2)
    }
  })

  it('按公式精确更新：p = sigmoid(θ-b)，θ += K(y-p)', () => {
    expect(updateTheta(0, 0, 1, 'practice')).toBeCloseTo(0 + 0.3 * (1 - 0.5), 12)
    expect(updateTheta(0, 0, 0, 'practice')).toBeCloseTo(0 + 0.3 * (0 - 0.5), 12)
    expect(updateTheta(1, 2, 1, 'diagnostic')).toBeCloseTo(
      1 + 0.15 * (1 - sigmoid(1 - 2)),
      12,
    )
  })

  it('学习率随场景变化：practice 步长大于 diagnostic', () => {
    const step = (mode: keyof typeof LEARNING_RATES) =>
      updateTheta(0, 0, 1, mode) - 0
    expect(step('practice')).toBeGreaterThan(step('diagnostic'))
    expect(step('review')).toBeGreaterThan(step('posttest'))
  })
})

describe('thetaAt', () => {
  it('dt=0 时返回原值', () => {
    expect(thetaAt(1.7, 0)).toBeCloseTo(1.7, 12)
  })

  it('dt 越大 thetaAt 越接近 PRIOR（性质测试）', () => {
    const theta = 1.2
    let previous = Number.POSITIVE_INFINITY
    for (const dt of [0, 1, 3, 7, 30, 365]) {
      const value = thetaAt(theta, dt)
      expect(Math.abs(value - PRIOR)).toBeLessThanOrEqual(previous + 1e-12)
      previous = Math.abs(value - PRIOR)
    }
  })

  it('dt 很大时收敛到 PRIOR', () => {
    expect(thetaAt(2, 365)).toBeCloseTo(PRIOR, 6)
  })

  it('按公式精确衰减：τ = BASE_HALFLIFE·(0.5+θ)', () => {
    expect(thetaAt(2, 5)).toBeCloseTo(PRIOR + 2 * Math.exp(-5 / (BASE_HALFLIFE * 2.5)), 12)
  })

  it('θ 很低时 τ 有下限防护，不发散', () => {
    const value = thetaAt(-2, 100)
    expect(Number.isFinite(value)).toBe(true)
    expect(value).toBeGreaterThanOrEqual(-2)
    expect(value).toBeLessThanOrEqual(PRIOR)
  })

  it('负 dt 按 0 处理', () => {
    expect(thetaAt(1.5, -3)).toBeCloseTo(1.5, 12)
  })

  it('thetaAtSnapshot 按毫秒时间戳换算天数', () => {
    expect(thetaAtSnapshot(snap(1, NOW - 2 * MS_PER_DAY), NOW)).toBeCloseTo(thetaAt(1, 2), 12)
  })
})

describe('prerequisiteClosure', () => {
  const graph = { c: ['b'], b: ['a'] }

  it('收集传递闭包（隔代前修）', () => {
    expect(prerequisiteClosure('c', graph).sort()).toEqual(['a', 'b'])
    expect(prerequisiteClosure('b', graph)).toEqual(['a'])
  })

  it('无前修返回空，未登记节点返回空', () => {
    expect(prerequisiteClosure('a', graph)).toEqual([])
    expect(prerequisiteClosure('x', graph)).toEqual([])
  })

  it('对环安全不死循环', () => {
    const cyclic = { a: ['b'], b: ['a'] }
    expect(prerequisiteClosure('a', cyclic).sort()).toEqual(['b'])
    const selfLoop = { a: ['a'] }
    expect(prerequisiteClosure('a', selfLoop)).toEqual([])
  })
})

describe('isBlocked（传递闭包上的门控）', () => {
  const graph = { c: ['b'], b: ['a'] }

  it('全达标时不被卡', () => {
    const thetas = { a: snap(2), b: snap(2), c: snap(2) }
    expect(isBlocked('c', thetas, NOW, graph)).toBe(false)
    expect(isBlocked('b', thetas, NOW, graph)).toBe(false)
    expect(isBlocked('a', thetas, NOW, graph)).toBe(false)
  })

  it('隔代前修未达标则被卡（性质测试）', () => {
    expect(isBlocked('c', { a: snap(-2), b: snap(2), c: snap(2) }, NOW, graph)).toBe(true)
    expect(isBlocked('c', { a: snap(2), b: snap(-2), c: snap(2) }, NOW, graph)).toBe(true)
  })

  it('前修从未学过（无记录）视为未达标', () => {
    expect(isBlocked('b', { b: snap(2) }, NOW, graph)).toBe(true)
  })

  it('前修随时间遗忘到阈值以下同样被卡', () => {
    const thetas = { a: snap(0.9, NOW - 60 * MS_PER_DAY), b: snap(2) }
    expect(isBlocked('b', thetas, NOW, graph)).toBe(true)
  })
})

describe('effectiveTheta', () => {
  const graph = { b: ['a'] }

  it('无未达标前修时等于自身衰减值', () => {
    expect(effectiveTheta('b', { a: snap(2), b: snap(1.3) }, NOW, graph)).toBeCloseTo(
      1.3,
      12,
    )
  })

  it('有未达标前修时按平均缺口折扣：θEff = θAt - LAMBDA·meanGap', () => {
    const value = effectiveTheta('b', { a: snap(-2), b: snap(2) }, NOW, graph)
    expect(value).toBeCloseTo(2 - LAMBDA * (TAU_B - (-2)), 12)
  })

  it('缺口只对未达标前修取平均', () => {
    const graph3 = { d: ['a', 'c'] }
    const thetas = { a: snap(2), c: snap(-1), d: snap(2) }
    expect(effectiveTheta('d', thetas, NOW, graph3)).toBeCloseTo(
      2 - LAMBDA * (TAU_B - (-1)),
      12,
    )
  })

  it('自身无记录视为 PRIOR', () => {
    expect(effectiveTheta('x', {}, NOW, graph)).toBeCloseTo(PRIOR, 12)
  })
})

describe('Beta 置信度', () => {
  it('updateBeta 答对计 alpha、答错计 beta', () => {
    expect(updateBeta(1, 1, 1)).toEqual({ alpha: 2, beta: 1 })
    expect(updateBeta(1, 1, 0)).toEqual({ alpha: 1, beta: 2 })
  })

  it('evidenceN 从 Beta(1,1) 先验起算', () => {
    expect(evidenceN(1, 1)).toBe(0)
    expect(evidenceN(4, 3)).toBe(5)
  })

  it('区间宽度随 evidenceN 增大而收窄（性质测试）', () => {
    const width = (alpha: number, beta: number) => {
      const [lo, hi] = interval(alpha, beta)
      return hi - lo
    }
    expect(width(3, 3)).toBeGreaterThan(width(7, 7))
    expect(width(7, 7)).toBeGreaterThan(width(27, 27))
    expect(width(27, 27)).toBeGreaterThan(width(102, 102))
  })

  it('Beta(1,1) 均匀分布的 90% 区间为 [0.05, 0.95]', () => {
    const [lo, hi] = interval(1, 1)
    expect(lo).toBeCloseTo(0.05, 6)
    expect(hi).toBeCloseTo(0.95, 6)
  })

  it('对称参数的区间跨越 0.5', () => {
    const [lo, hi] = interval(5, 5)
    expect(lo).toBeLessThan(0.5)
    expect(hi).toBeGreaterThan(0.5)
  })

  it('置信度越大区间越宽', () => {
    const [lo80, hi80] = interval(5, 5, 0.8)
    const [lo95, hi95] = interval(5, 5, 0.95)
    expect(hi80 - lo80).toBeLessThan(hi95 - lo95)
  })

  it('非法参数抛错', () => {
    expect(() => interval(0, 5)).toThrow('Beta 参数必须为正')
    expect(() => interval(5, -1)).toThrow('Beta 参数必须为正')
    expect(() => interval(5, 5, 1)).toThrow('置信度')
    expect(() => interval(5, 5, 0)).toThrow('置信度')
  })

  it('betaCdf 边界与已知值', () => {
    expect(betaCdf(0, 2, 2)).toBe(0)
    expect(betaCdf(1, 2, 2)).toBe(1)
    expect(betaCdf(0.5, 2, 2)).toBeCloseTo(0.5, 12)
    expect(betaCdf(0.25, 1, 1)).toBeCloseTo(0.25, 12)
  })

  it('小参数（触发 logGamma 反射分支）仍给出有效区间', () => {
    const [lo, hi] = interval(0.4, 0.6)
    expect(lo).toBeGreaterThan(0)
    expect(hi).toBeLessThan(1)
    expect(lo).toBeLessThan(hi)
  })
})