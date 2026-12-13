import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chatCompletion } from '../src/llm/provider'
import { structuredCall } from '../src/llm/structured'
const settings = {
  baseURL: 'https://example.test/v1/',
  defaultModel: 'demo',
  apiKey: 'test-only',
  mode: 'rag' as const,
}
const messages = [{ role: 'user' as const, content: 'Hello' }]
const fetchMock = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', fetchMock.mockReset()))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
function reply(content: unknown) {
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ choices: [{ message: { content } }] }),
  })
}
describe('模型调用', () => {
  it('规范化地址并发送模型、消息与密钥', async () => {
    reply('OK')
    expect(await chatCompletion(settings, messages)).toBe('OK')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.test/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer test-only' }),
        body: JSON.stringify({ model: 'demo', messages, stream: false }),
      }),
    )
  })
  it('不在 HTTP 错误中泄露服务端响应', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401 })
    await expect(chatCompletion(settings, messages)).rejects.toThrow('HTTP 401')
  })
  it.each([null, '', 123])('拒绝空或非文本响应 %s', async (content) => {
    reply(content)
    await expect(chatCompletion(settings, messages)).rejects.toThrow('有效文本')
  })
  it('处理网络错误', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(chatCompletion(settings, messages)).rejects.toThrow('跨域配置')
  })
  it('超时中断请求', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation(
      (_url, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          ),
        ),
    )
    const pending = expect(chatCompletion(settings, messages, { timeoutMs: 100 })).rejects.toThrow(
      '超时',
    )
    await vi.advanceTimersByTimeAsync(100)
    await pending
  })
  it('响应用户取消', async () => {
    const controller = new AbortController()
    fetchMock.mockImplementation(
      (_url, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          ),
        ),
    )
    const pending = expect(
      chatCompletion(settings, messages, { signal: controller.signal }),
    ).rejects.toThrow('取消')
    controller.abort()
    await pending
  })
  it('剥离 JSON 代码围栏并调用验证器', async () => {
    reply('```json\n{"ok":true}\n```')
    expect(await structuredCall({ settings, messages, parse: JSON.parse })).toEqual({ ok: true })
  })
  it('解析失败不泄露模型原始响应', async () => {
    reply('bad data')
    await expect(structuredCall({ settings, messages, parse: JSON.parse })).rejects.toThrow(
      '不符合预期格式',
    )
  })
})
