import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assertModelCallAllowed } from '../src/llm/guard'
import { chatCompletion } from '../src/llm/provider'
import { readSettings } from '../src/llm/settings'
import { db } from '../src/storage/db'
import { usageRepository } from '../src/storage/repositories/usage'

const baseSettings = { baseURL: 'https://example.test/v1', defaultModel: 'demo', apiKey: 'test-key' }
const messages = [{ role: 'user' as const, content: 'hi' }]
const fetchMock = vi.fn()

beforeEach(async () => {
  vi.stubGlobal('fetch', fetchMock.mockReset())
  await Promise.all(db.tables.map((table) => table.clear()))
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('统一权限门禁', () => {
  it('本地模式禁止模型请求', () => {
    expect(() => assertModelCallAllowed({ ...baseSettings, mode: 'local' })).toThrow('本地模式')
  })

  it('RAG / 语义增强模式必须有 API Key', () => {
    expect(() => assertModelCallAllowed({ ...baseSettings, apiKey: '', mode: 'rag' })).toThrow(
      'API Key',
    )
    expect(() => assertModelCallAllowed({ ...baseSettings, mode: 'rag' })).not.toThrow()
    expect(() => assertModelCallAllowed({ ...baseSettings, mode: 'semantic' })).not.toThrow()
  })

  it('默认配置为本地模式', () => {
    expect(readSettings().mode).toBe('local')
  })
})

describe('默认配置下不发起模型请求', () => {
  it('本地模式直接拒绝且不调用 fetch', async () => {
    await expect(chatCompletion({ ...baseSettings, mode: 'local' }, messages)).rejects.toThrow(
      '本地模式',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('用量记录', () => {
  it('记录服务返回的实际 token 用量，不含密钥', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'OK' } }],
        usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
      }),
    })
    await chatCompletion({ ...baseSettings, mode: 'rag' }, messages)
    const records = await usageRepository.all()
    expect(records).toHaveLength(1)
    expect(records[0].promptTokens).toBe(10)
    expect(records[0].completionTokens).toBe(20)
    expect(records[0].totalTokens).toBe(30)
    expect(JSON.stringify(records[0])).not.toContain('test-key')
  })

  it('响应无 usage 时不记录', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'OK' } }] }),
    })
    await chatCompletion({ ...baseSettings, mode: 'rag' }, messages)
    expect(await usageRepository.all()).toHaveLength(0)
  })
})