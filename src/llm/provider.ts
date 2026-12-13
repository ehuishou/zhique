import { validateSettings, type LlmSettings } from './settings'
import { assertModelCallAllowed, trackModelRequest } from './guard'
import { recordUsage, type TokenUsage } from './usage'
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}
export interface CompletionOptions {
  signal?: AbortSignal
  timeoutMs?: number
  purpose?: string
}
export async function chatCompletion(
  settings: LlmSettings,
  messages: ChatMessage[],
  options: CompletionOptions = {},
): Promise<string> {
  const config = validateSettings(settings)
  assertModelCallAllowed(config)
  if (!messages.length) throw new Error('消息不能为空')
  const timeoutMs = options.timeoutMs ?? 30_000
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('请求超时时间必须大于 0')
  const controller = new AbortController()
  const untrack = trackModelRequest(controller)
  let timedOut = false
  const abort = () => controller.abort()
  options.signal?.addEventListener('abort', abort, { once: true })
  if (options.signal?.aborted) controller.abort()
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  try {
    controller.signal.throwIfAborted()
    const response = await fetch(config.baseURL + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: 'Bearer ' + config.apiKey } : {}),
      },
      body: JSON.stringify({ model: config.defaultModel, messages, stream: false }),
      signal: controller.signal,
    })
    if (!response.ok) {
      const hint =
        response.status === 401
          ? '请检查 API Key'
          : response.status === 429
            ? '请求过于频繁或额度不足，请稍后重试'
            : '请检查服务状态及 API 地址'
      throw new Error('模型请求失败（HTTP ' + response.status + '）：' + hint)
    }
    let data: unknown
    try {
      data = await response.json()
    } catch {
      throw new Error('模型服务返回了无效 JSON')
    }
    controller.signal.throwIfAborted()
    const content = (data as { choices?: { message?: { content?: unknown } }[] } | null)
      ?.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) throw new Error('模型服务未返回有效文本')
    const usage = (data as { usage?: TokenUsage } | null)?.usage
    await recordUsage(config, options.purpose ?? 'chat', usage)
    return content
  } catch (error) {
    if (controller.signal.aborted)
      throw new Error(timedOut ? '模型请求超时，请稍后重试' : '模型请求已取消')
    if (error instanceof TypeError)
      throw new Error('无法连接模型服务，请检查网络、API 地址及服务的跨域配置')
    throw error
  } finally {
    untrack()
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', abort)
  }
}
