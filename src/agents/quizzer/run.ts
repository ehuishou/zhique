import { structuredCall } from '@llm/structured'
import { uuid } from '@core/utils'
import type { QuizzerInput, QuizzerOutput } from './schema'

const PROMPT =
  '你是出题助手。仅根据给出的证据出选择题或填空题，不得补充资料外的事实。返回 JSON {questions:[{kind:"choice"|"blank",stem,options,answer,rubric,difficulty,sourceChunkIds}]}。每题必须引用至少一个实际给出的证据 id；选择题必须有 2–4 个互斥选项且答案恰在其中，填空题答案须为短文本。'

export function parseQuestions(raw: string, input: QuizzerInput): QuizzerOutput {
  const value = JSON.parse(raw)
  if (
    !value ||
    !Array.isArray(value.questions) ||
    !value.questions.length ||
    value.questions.length > 10
  ) {
    throw Error('题目格式无效')
  }
  const sources = new Set(input.evidence.map((p) => p.id))
  const questions = value.questions.map((q: Record<string, unknown>) => {
    if (
      !q ||
      (q.kind !== 'choice' && q.kind !== 'blank') ||
      typeof q.stem !== 'string' ||
      !q.stem.trim() ||
      q.stem.length > 2000 ||
      typeof q.answer !== 'string' ||
      !q.answer.trim() ||
      !Array.isArray(q.sourceChunkIds) ||
      !q.sourceChunkIds.length ||
      !q.sourceChunkIds.every((id) => typeof id === 'string' && sources.has(id)) ||
      !Number.isInteger(q.difficulty) ||
      Number(q.difficulty) < 1 ||
      Number(q.difficulty) > 5
    ) {
      throw Error('题目结构或出处无效')
    }
    const options = Array.isArray(q.options) ? q.options.map(String) : []
    if (q.kind === 'choice') {
      if (
        options.length < 2 ||
        options.length > 4 ||
        new Set(options).size !== options.length ||
        options.filter((option) => option === q.answer).length !== 1
      ) {
        throw Error('选择题选项或答案无效')
      }
    }
    return {
      id: uuid(),
      courseId: input.courseId,
      nodeIds: [input.nodeId],
      kind: q.kind,
      stem: q.stem.trim(),
      options: q.kind === 'choice' ? options : [],
      answer: q.answer.trim(),
      rubric: typeof q.rubric === 'string' ? q.rubric : '',
      difficulty: Number(q.difficulty),
      sourceChunkIds: [
        ...new Set(
          (q.sourceChunkIds as string[]).map(
            (id) => input.evidence.find((p) => p.id === id)!.sourceChunkId,
          ),
        ),
      ],
      verified: 'pending' as const,
      createdAt: Date.now(),
    }
  })
  return { questions }
}

export async function runQuizzer(input: QuizzerInput): Promise<QuizzerOutput> {
  if (!input.evidence.length) throw Error('请先检索证据')
  return structuredCall({
    settings: input.settings,
    signal: input.signal,
    timeoutMs: 60000,
    messages: [
      { role: 'system', content: PROMPT },
      {
        role: 'user',
        content: JSON.stringify({
          nodeName: input.nodeName,
          count: input.count,
          evidence: input.evidence.map((p) => ({ id: p.id, page: p.pageNo, text: p.text })),
        }),
      },
    ],
    parse: (raw) => parseQuestions(raw, input),
  })
}
