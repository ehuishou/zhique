import { cancelModelRequests } from './guard'
export type ModelMode = 'local' | 'rag' | 'semantic'

export interface LlmSettings {
  baseURL: string
  defaultModel: string
  apiKey: string
  /** 运行模式：local 本地（默认，零模型请求）/ rag RAG 标准 / semantic 语义增强。 */
  mode?: ModelMode
  /** 嵌入服务单独配置，不回退到聊天模型或聊天密钥。 */
  embeddingModel?: string
  embeddingBaseURL?: string
  embeddingApiKey?: string
}

const STORAGE_KEY = 'knowledgeloop.llm.settings'
const defaults = (): LlmSettings => ({
  baseURL: import.meta.env.VITE_LLM_BASE_URL || 'https://api.deepseek.com',
  defaultModel: import.meta.env.VITE_LLM_DEFAULT_MODEL || 'deepseek-flash',
  apiKey: '',
  mode: 'local',
  embeddingModel: import.meta.env.VITE_EMBEDDING_MODEL || 'text-embedding-3-small',
})
export function validateSettings(settings: LlmSettings): LlmSettings {
  const normalized: LlmSettings = {
    baseURL: settings.baseURL.trim().replace(/\/+$/, ''),
    defaultModel: settings.defaultModel.trim(),
    apiKey: settings.apiKey.trim(),
    mode: settings.mode === 'rag' || settings.mode === 'semantic' ? settings.mode : 'local',
    embeddingModel: settings.embeddingModel?.trim() || undefined,
    embeddingBaseURL: settings.embeddingBaseURL?.trim().replace(/\/+$/, '') || '',
    embeddingApiKey: settings.embeddingApiKey?.trim() || '',
  }
  let url: URL
  try {
    url = new URL(normalized.baseURL)
  } catch {
    throw new Error('请输入有效的 API 地址')
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('API 地址须为 HTTP(S) 地址，且不包含凭据、查询参数或片段')
  }
  if (!normalized.defaultModel) throw new Error('请输入模型名称')
  return normalized
}
export function readSettings(): LlmSettings {
  const fallback = defaults()
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback
    const data = parsed as Record<string, unknown>
    return {
      baseURL:
        typeof data.baseURL === 'string' && data.baseURL.trim() ? data.baseURL : fallback.baseURL,
      defaultModel:
        typeof data.defaultModel === 'string' && data.defaultModel.trim()
          ? data.defaultModel
          : fallback.defaultModel,
      apiKey: typeof data.apiKey === 'string' ? data.apiKey : '',
      embeddingBaseURL: typeof data.embeddingBaseURL === 'string' ? data.embeddingBaseURL : '',
      embeddingApiKey: typeof data.embeddingApiKey === 'string' ? data.embeddingApiKey : '',
      mode:
        data.mode === 'local' || data.mode === 'rag' || data.mode === 'semantic'
          ? data.mode
          : fallback.mode,
      embeddingModel:
        typeof data.embeddingModel === 'string' ? data.embeddingModel : fallback.embeddingModel,
    }
  } catch {
    return fallback
  }
}
export function writeSettings(settings: LlmSettings): void {
  const normalized = validateSettings(settings)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized))
    cancelModelRequests()
  } catch {
    throw new Error('浏览器无法保存设置，请检查站点存储权限或可用空间')
  }
}

export function embeddingSettings(settings: LlmSettings): LlmSettings {
  if (settings.mode !== 'semantic')
    throw new Error('本地模式或 RAG 标准模式不能调用嵌入服务，请先开启语义增强模式')
  if (!settings.embeddingBaseURL?.trim() || !settings.embeddingModel?.trim())
    throw new Error('请单独配置嵌入 API 地址和嵌入模型')
  return validateSettings({
    ...settings,
    baseURL: settings.embeddingBaseURL,
    apiKey: settings.embeddingApiKey ?? '',
    defaultModel: settings.embeddingModel,
  })
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === null) cancelModelRequests()
  })
}
