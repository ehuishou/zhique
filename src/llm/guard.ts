import type { LlmSettings } from './settings'

/**
 * 统一模型调用权限检查（聊天生成与嵌入共用的唯一门禁）。
 * 本地模式（默认）禁止一切模型请求；RAG / 语义增强模式必须已配置 API Key。
 * 密钥只用于本次请求头，不进入任何日志或用量记录。
 */
export function assertModelCallAllowed(settings: LlmSettings): void {
  if (settings.mode !== 'rag' && settings.mode !== 'semantic') {
    throw new Error('当前为本地模式，不发起模型请求；如需模型能力，请在设置页切换模式')
  }
  if (!settings.apiKey.trim()) {
    throw new Error('请先在设置页填写 API Key')
  }
}
const activeRequests = new Set<AbortController>()
export function trackModelRequest(controller: AbortController): () => void {
  activeRequests.add(controller)
  return () => {
    activeRequests.delete(controller)
  }
}
/** 保存设置时立即取消旧配置下的请求，包括切回本地模式。 */
export function cancelModelRequests(): void {
  for (const controller of activeRequests) controller.abort()
  activeRequests.clear()
}
