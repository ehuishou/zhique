import { assertModelCallAllowed, trackModelRequest } from './guard'
import { embeddingSettings, type LlmSettings } from './settings'
import { recordUsage, type TokenUsage } from './usage'

export interface EmbeddingOptions {
  signal?: AbortSignal
  timeoutMs?: number
}

interface EmbeddingRow {
  embedding?: unknown
  index?: unknown
}

/** 批量文本嵌入：调用 OpenAI 兼容 /embeddings 接口；密钥只用于本次请求头。 */
export async function embedTexts(
  settings: LlmSettings,
  texts: readonly string[],
  options: EmbeddingOptions = {},
): Promise<number[][]> {
  const config = embeddingSettings(settings)
  assertModelCallAllowed(config)
  const inputs = texts.map((text) => text.trim())
  if (!inputs.length || inputs.some((text) => !text)) throw new Error('嵌入文本不能为空')
  const model = config.defaultModel
  if (!model) throw new Error('未配置嵌入模型')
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
    const response = await fetch(config.baseURL + '/embeddings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: 'Bearer ' + config.apiKey } : {}),
      },
      body: JSON.stringify({ model, input: inputs }),
      signal: controller.signal,
    })
    if (!response.ok) {
      const hint =
        response.status === 401
          ? '请检查 API Key'
          : response.status === 429
            ? '请求过于频繁或额度不足，请稍后重试'
            : '请检查服务状态、API 地址及是否支持嵌入接口'
      throw new Error('嵌入请求失败（HTTP ' + response.status + '）：' + hint)
    }
    let data: unknown
    try {
      data = await response.json()
    } catch {
      throw new Error('嵌入服务返回了无效 JSON')
    }
    controller.signal.throwIfAborted()
    const payload = data as { data?: EmbeddingRow[]; usage?: TokenUsage } | null
    const rows = payload?.data
    if (!Array.isArray(rows) || rows.length !== inputs.length)
      throw new Error('嵌入服务返回的向量数量不匹配')
    const parsed = rows.map((row, position) => {
      const vector = row?.embedding
      if (
        !Array.isArray(vector) ||
        !vector.length ||
        !vector.every((value) => typeof value === 'number' && Number.isFinite(value))
      )
        throw new Error('嵌入服务返回了无效向量')
      if (
        row.index !== undefined &&
        (typeof row.index !== 'number' || !Number.isInteger(row.index))
      )
        throw new Error('嵌入服务返回的向量索引无效')
      return {
        index: typeof row?.index === 'number' && Number.isInteger(row.index) ? row.index : position,
        vector: vector as number[],
      }
    })
    if (
      new Set(parsed.map((row) => row.index)).size !== inputs.length ||
      parsed.some((row) => row.index < 0 || row.index >= inputs.length)
    )
      throw new Error('嵌入服务返回的向量索引无效')
    parsed.sort((a, b) => a.index - b.index)
    const dimension = parsed[0].vector.length
    if (parsed.some((row) => row.vector.length !== dimension)) throw new Error('嵌入向量维度不一致')
    await recordUsage(config, 'embedding', payload?.usage)
    return parsed.map((row) => row.vector)
  } catch (error) {
    if (controller.signal.aborted)
      throw new Error(timedOut ? '嵌入请求超时，请稍后重试' : '嵌入请求已取消')
    if (error instanceof TypeError)
      throw new Error('无法连接嵌入服务，请检查网络、API 地址及服务的跨域配置')
    throw error
  } finally {
    untrack()
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', abort)
  }
}
