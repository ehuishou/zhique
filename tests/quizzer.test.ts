import { describe, expect, it } from 'vitest'
import { parseQuestions } from '../src/agents/quizzer/run'
import type { QuizzerInput } from '../src/agents/quizzer/schema'
import type { Passage } from '../src/core/retrieval'

const evidence: Passage[] = [
  {
    id: 'p1',
    courseId: 'course-1',
    materialId: 'm1',
    sourceChunkId: 'c1',
    pageNo: 1,
    startOffset: 0,
    endOffset: 12,
    text: '关系模型是数据库的核心',
    contentHash: 'h1',
  },
  {
    id: 'p2',
    courseId: 'course-1',
    materialId: 'm1',
    sourceChunkId: 'c2',
    pageNo: 2,
    startOffset: 0,
    endOffset: 12,
    text: 'B+树是平衡多路搜索树',
    contentHash: 'h2',
  },
]

const input = (over: Partial<QuizzerInput> = {}): QuizzerInput => ({
  nodeId: 'n1',
  nodeName: '关系模型',
  courseId: 'course-1',
  evidence,
  count: 3,
  settings: { baseURL: 'https://api.test', defaultModel: 'm', apiKey: 'sk-test', mode: 'rag' },
  ...over,
})

const raw = (questions: unknown[]) => JSON.stringify({ questions })

const choice = {
  kind: 'choice',
  stem: '关系模型是什么',
  options: ['模型', '树'],
  answer: '模型',
  rubric: '考查基本概念',
  difficulty: 3,
  sourceChunkIds: ['p1'],
}

describe('parseQuestions', () => {
  it('合法题目写入待审核状态，并绑定知识点与课程', () => {
    const output = parseQuestions(raw([choice]), input())
    expect(output.questions).toHaveLength(1)
    const question = output.questions[0]
    expect(question.verified).toBe('pending')
    expect(question.nodeIds).toEqual(['n1'])
    expect(question.courseId).toBe('course-1')
    expect(question.options).toEqual(['模型', '树'])
    expect(question.sourceChunkIds).toEqual(['c1'])
    expect(question.id).toBeTruthy()
    expect(question.createdAt).toBeGreaterThan(0)
  })

  it('填空题不保留选项', () => {
    const blank = { ...choice, kind: 'blank', options: undefined, answer: '关系模型' }
    const output = parseQuestions(raw([blank]), input())
    expect(output.questions[0].options).toEqual([])
  })

  it('出处必须是本次证据中的片段', () => {
    expect(() => parseQuestions(raw([{ ...choice, sourceChunkIds: ['p9'] }]), input())).toThrow(
      '题目结构或出处无效',
    )
    expect(() => parseQuestions(raw([{ ...choice, sourceChunkIds: [] }]), input())).toThrow(
      '题目结构或出处无效',
    )
  })

  it('选择题选项互斥且答案唯一命中', () => {
    expect(() =>
      parseQuestions(raw([{ ...choice, options: ['模型', '模型'], answer: '模型' }]), input()),
    ).toThrow('选择题选项或答案无效')
    expect(() =>
      parseQuestions(raw([{ ...choice, options: ['模型', '树'], answer: '表' }]), input()),
    ).toThrow('选择题选项或答案无效')
    expect(() =>
      parseQuestions(raw([{ ...choice, options: ['模型'], answer: '模型' }]), input()),
    ).toThrow('选择题选项或答案无效')
  })

  it('难度必须为 1–5 的整数', () => {
    for (const difficulty of [0, 6, 3.5]) {
      expect(() => parseQuestions(raw([{ ...choice, difficulty }]), input())).toThrow(
        '题目结构或出处无效',
      )
    }
  })

  it('题量为空或超过上限时拒绝', () => {
    expect(() => parseQuestions(raw([]), input())).toThrow('题目格式无效')
    const tooMany = Array.from({ length: 11 }, () => choice)
    expect(() => parseQuestions(raw(tooMany), input())).toThrow('题目格式无效')
  })

  it('非 JSON 返回时抛出格式错误', () => {
    expect(() => parseQuestions('不是 JSON', input())).toThrow()
  })
})
