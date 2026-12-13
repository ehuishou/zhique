// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  accuracy,
  coverage,
  pointBiserial,
  prePostEquivalence,
  validateItem,
  type AssessItem,
} from '../src/core/assess'

const choiceItem = (overrides: Partial<AssessItem> = {}): AssessItem => ({
  kind: 'choice',
  stem: '关系代数中，σ 运算的作用是什么？',
  options: ['筛选元组', '取出属性列', '合并关系', '排序元组'],
  answer: '筛选元组',
  difficulty: 2,
  nodeIds: ['node-relational'],
  ...overrides,
})

describe('validateItem', () => {
  it('正常题通过', () => {
    expect(validateItem(choiceItem())).toEqual([])
    expect(
      validateItem({
        kind: 'blank',
        stem: 'm 阶 B+树每个节点最多有____个孩子。',
        options: [],
        answer: 'm',
        difficulty: 3,
        nodeIds: ['node-bptree'],
      }),
    ).toEqual([])
  })

  it('题干为空', () => {
    expect(validateItem(choiceItem({ stem: '  ' }))).toContain('题干为空')
  })

  it('未关联知识点', () => {
    expect(validateItem(choiceItem({ nodeIds: [] }))).toContain('未关联知识点')
  })

  it('选项互斥：重复选项被检出', () => {
    expect(
      validateItem(choiceItem({ options: ['A', 'A', 'B', 'C'] })),
    ).toContainEqual(expect.stringContaining('选项重复'))
  })

  it('答案唯一：不在选项中 / 匹配多个选项', () => {
    expect(validateItem(choiceItem({ answer: '不存在' }))).toContain('答案不在选项中')
    expect(
      validateItem(choiceItem({ options: ['同', '同', '异', '他'], answer: '同' })),
    ).toContain('答案与多个选项匹配')
  })

  it('选项不足两个', () => {
    expect(validateItem(choiceItem({ options: ['唯一'] }))).toContain('选择题至少需要两个选项')
  })

  it('题干泄露答案被检出（长度 ≥ 2 才检查）', () => {
    expect(
      validateItem(choiceItem({ stem: '本题答案是完全传递依赖', answer: '完全传递依赖' })),
    ).toContain('题干可能泄露答案')
    expect(
      validateItem({
        kind: 'blank',
        stem: 'm 阶 B+树每个节点最多有 m 个孩子',
        options: [],
        answer: 'm',
        difficulty: 3,
        nodeIds: ['node-bptree'],
      }),
    ).toEqual([])
  })

  it('数值题量纲不一致被检出，一致则通过', () => {
    expect(
      validateItem(choiceItem({ options: ['10ms', '1s', '100ms', '10s'], answer: '10ms' })),
    ).toContainEqual(expect.stringContaining('量纲'))
    expect(validateItem(choiceItem({ options: ['1天', '2天', '3天', '7天'], answer: '3天' }))).toEqual([])
    expect(
      validateItem(choiceItem({ options: ['1NF', '2NF', '3NF', 'BCNF'], answer: '3NF' })),
    ).toEqual([])
  })

  it('填空题答案为空被检出', () => {
    expect(
      validateItem({
        kind: 'blank',
        stem: '答案为____。',
        options: [],
        answer: ' ',
        difficulty: 1,
        nodeIds: ['node-x'],
      }),
    ).toContain('填空题答案为空')
  })
})

describe('prePostEquivalence', () => {
  const item = (difficulty: number, nodeIds: string[]): AssessItem => ({
    kind: 'choice',
    stem: '题干',
    options: ['A', 'B', 'C', 'D'],
    answer: 'A',
    difficulty,
    nodeIds,
  })

  it('难度分布与覆盖一致时判定等值', () => {
    const pre = [item(2, ['a', 'b']), item(3, ['c'])]
    const post = [item(2.2, ['a', 'b']), item(2.8, ['c'])]
    const result = prePostEquivalence(pre, post)
    expect(result.equivalent).toBe(true)
    expect(result.reasons).toHaveLength(3)
  })

  it('难度均值差过大判定不等值并给出理由', () => {
    const pre = [item(1, ['a']), item(1, ['b'])]
    const post = [item(4, ['a']), item(4, ['b'])]
    const result = prePostEquivalence(pre, post)
    expect(result.equivalent).toBe(false)
    expect(result.reasons.some((line) => line.includes('难度均值差') && line.includes('未通过'))).toBe(
      true,
    )
  })

  it('难度标准差差过大判定不等值', () => {
    const pre = [item(1, ['a']), item(5, ['a'])]
    const post = [item(3, ['a']), item(3.1, ['a'])]
    const result = prePostEquivalence(pre, post)
    expect(result.equivalent).toBe(false)
    expect(
      result.reasons.some((line) => line.includes('标准差') && line.includes('未通过')),
    ).toBe(true)
  })

  it('知识点覆盖差异过大判定不等值', () => {
    const pre = [item(2, ['a', 'b'])]
    const post = [item(2, ['c', 'd'])]
    const result = prePostEquivalence(pre, post)
    expect(result.equivalent).toBe(false)
    expect(result.reasons.some((line) => line.includes('Jaccard') && line.includes('未通过'))).toBe(
      true,
    )
  })

  it('任一组为空判定不等值', () => {
    const result = prePostEquivalence([], [item(2, ['a'])])
    expect(result.equivalent).toBe(false)
    expect(result.reasons).toContain('两组题目均不能为空')
  })

  it('两组均为空时覆盖按约定通过但整体仍不等值', () => {
    const result = prePostEquivalence([], [])
    expect(result.equivalent).toBe(false)
  })
})

describe('accuracy', () => {
  it('无作答返回 0', () => {
    expect(accuracy([])).toBe(0)
  })

  it('正确率为 correct 均值', () => {
    const attempts = [
      { userId: 'u1', itemId: 'q1', correct: true },
      { userId: 'u2', itemId: 'q1', correct: false },
      { userId: 'u3', itemId: 'q1', correct: true },
    ]
    expect(accuracy(attempts)).toBeCloseTo(2 / 3, 12)
  })
})

describe('pointBiserial', () => {
  it('无作答返回空对象', () => {
    expect(pointBiserial([])).toEqual({})
  })

  it('手算小例子：区分度好的题 r > 0', () => {
    const attempts = [
      { userId: 'u1', itemId: 'q1', correct: true },
      { userId: 'u1', itemId: 'q2', correct: true },
      { userId: 'u2', itemId: 'q1', correct: false },
      { userId: 'u2', itemId: 'q2', correct: true },
      { userId: 'u3', itemId: 'q1', correct: false },
      { userId: 'u3', itemId: 'q2', correct: false },
    ]
    const result = pointBiserial(attempts)
    expect(result.q1).toBeCloseTo(1.5 * Math.sqrt(2) / 3, 6)
    expect(result.q2).toBeCloseTo(1.5 * Math.sqrt(2) / 3, 6)
  })

  it('所有人总分相同（无方差）时返回 0', () => {
    const attempts = [
      { userId: 'u1', itemId: 'q1', correct: true },
      { userId: 'u1', itemId: 'q2', correct: false },
      { userId: 'u2', itemId: 'q1', correct: false },
      { userId: 'u2', itemId: 'q2', correct: true },
    ]
    const result = pointBiserial(attempts)
    expect(result.q1).toBe(0)
    expect(result.q2).toBe(0)
  })

  it('某题全员答对或全员答错时返回 0', () => {
    const attempts = [
      { userId: 'u1', itemId: 'q1', correct: true },
      { userId: 'u2', itemId: 'q1', correct: true },
      { userId: 'u1', itemId: 'q2', correct: true },
      { userId: 'u2', itemId: 'q2', correct: false },
    ]
    const result = pointBiserial(attempts)
    expect(result.q1).toBe(0)
    expect(result.q2).not.toBe(0)
  })
})

describe('coverage', () => {
  it('按已答知识点占全部知识点的比例计算', () => {
    expect(coverage(['a', 'b', 'a'], ['a', 'b', 'c'])).toBeCloseTo(2 / 3, 12)
    expect(coverage(['a'], ['a', 'b', 'c'])).toBeCloseTo(1 / 3, 12)
  })

  it('忽略不在全部知识点内的作答', () => {
    expect(coverage(['x', 'a'], ['a', 'b'])).toBeCloseTo(1 / 2, 12)
  })

  it('全部覆盖为 1，分母为 0 为 0', () => {
    expect(coverage(['a', 'b'], ['a', 'b'])).toBe(1)
    expect(coverage(['a'], [])).toBe(0)
  })
})