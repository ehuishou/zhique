import type { LlmSettings } from './settings'
import { chatCompletion, type ChatMessage, type CompletionOptions } from './provider'
export interface StructuredCallOptions<T> extends CompletionOptions {
  settings: LlmSettings
  messages: ChatMessage[]
  parse: (raw: string) => T
}
export async function structuredCall<T>(options: StructuredCallOptions<T>): Promise<T> {
  const raw = await chatCompletion(options.settings, options.messages, options)
  const fenced = raw.trim().match(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i)
  try {
    return options.parse(fenced ? fenced[1].trim() : raw.trim())
  } catch {
    throw new Error('模型返回的数据不符合预期格式，请重试')
  }
}
