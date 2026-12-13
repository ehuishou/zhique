import { uuid } from '@core/utils'
import type { LlmSettings } from './settings'

export interface TokenUsage {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
}

/**
 * 记录模型调用用量（仅计量信息，不含密钥与请求内容）。
 * 记录失败（如无 IndexedDB 的测试环境）静默跳过，不影响主流程。
 */
export async function recordUsage(
  settings: LlmSettings,
  purpose: string,
  usage: TokenUsage | undefined,
): Promise<void> {
  if (!usage) return
  try {
    const { usageRepository } = await import('@storage/repositories/usage')
    await usageRepository.put({
      id: uuid(),
      ts: Date.now(),
      service: settings.baseURL,
      model: settings.defaultModel,
      purpose,
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
      totalTokens: usage.total_tokens,
    })
  } catch {
    /* v8 ignore next 3 */
  }
}