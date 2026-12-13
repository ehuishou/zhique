import { useEffect, useState, type FormEvent } from 'react'
import { readSettings, writeSettings, type ModelMode } from '@llm/settings'
import { seedDatabase } from '@storage/seed'
import type { UsageRecord } from '@storage/types'
import { buildMcpIndex, exportMcpKnowledgePackage } from '@services/mcp-export'

export default function SettingsPage() {
  const [settings, setSettings] = useState(readSettings)
  const [saveMessage, setSaveMessage] = useState('')
  const [saveError, setSaveError] = useState('')
  const [seedMessage, setSeedMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [usage, setUsage] = useState<UsageRecord[]>([])
  const [mcpMessage, setMcpMessage] = useState('')
  const [mcpBusy, setMcpBusy] = useState(false)

  useEffect(() => {
    let active = true
    import('@storage/repositories/usage')
      .then(({ usageRepository }) => usageRepository.recent(20))
      .then((records) => {
        if (active) setUsage(records)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    try {
      writeSettings(settings)
      setSaveError('')
      setSaveMessage('已保存')
    } catch (error) {
      setSaveMessage('')
      setSaveError(error instanceof Error ? error.message : String(error))
    }
  }

  const handleSeed = async () => {
    if (!window.confirm('此操作会清空现有资料、学习记录和问答缓存，替换为演示数据。确定重置吗？'))
      return
    setBusy(true)
    setSeedMessage('')
    try {
      await seedDatabase({ reset: true })
      setSeedMessage('已重置并写入《数据库原理》演示数据')
    } catch (error) {
      setSeedMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h1>设置</h1>
      <form className="settings-form" onSubmit={handleSave}>
        <h2>模型服务</h2>
        <div className="field-grid">
          <label>
            运行模式
            <select
              value={settings.mode ?? 'local'}
              onChange={(event) =>
                setSettings({ ...settings, mode: event.target.value as ModelMode })
              }
            >
              <option value="local">本地（不发起模型请求）</option>
              <option value="rag">RAG 标准</option>
              <option value="semantic">语义增强</option>
            </select>
          </label>
          <label>
            模型名称
            <input
              value={settings.defaultModel}
              onChange={(event) => setSettings({ ...settings, defaultModel: event.target.value })}
            />
          </label>
          <div className="field-wide">
            <label>
              API 地址
              <input
                value={settings.baseURL}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setSettings({ ...settings, baseURL: event.target.value })}
              />
            </label>
          </div>
          <div className="field-wide">
            <label>
              API Key
              <input
                type="password"
                value={settings.apiKey}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setSettings({ ...settings, apiKey: event.target.value })}
              />
            </label>
          </div>
        </div>
        <h2>嵌入服务（语义增强）</h2>
        <p className="field-hint">
          语义增强需单独配置支持 embeddings 的服务，聊天密钥不会自动用于嵌入请求。
        </p>
        <div className="field-grid">
          <label>
            嵌入 API 地址
            <input
              value={settings.embeddingBaseURL ?? ''}
              placeholder="https://服务地址/v1"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) =>
                setSettings({ ...settings, embeddingBaseURL: event.target.value })
              }
            />
          </label>
          <label>
            嵌入 API Key
            <input
              type="password"
              value={settings.embeddingApiKey ?? ''}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) =>
                setSettings({ ...settings, embeddingApiKey: event.target.value })
              }
            />
          </label>
          <div className="field-wide">
            <label>
              嵌入模型（语义增强）
              <input
                value={settings.embeddingModel ?? ''}
                placeholder="默认 text-embedding-3-small"
                autoComplete="off"
                spellCheck={false}
                onChange={(event) =>
                  setSettings({ ...settings, embeddingModel: event.target.value })
                }
              />
            </label>
          </div>
        </div>
        <div className="actions">
          <button type="submit">保存设置</button>
        </div>
        {saveMessage && (
          <p role="status" className="notice success">
            {saveMessage}
          </p>
        )}
        {saveError && (
          <p role="alert" className="notice error">
            {saveError}
          </p>
        )}
      </form>
      <h2>MCP 知识库</h2>
      <p className="field-hint">保存语义增强设置后，建立当前课程的完整向量索引（会调用嵌入 API，可能产生费用）。导出使用已有向量，不发起 API 请求。知识包包含课程原文、图谱与学习掌握度，不含 API Key。资料或学习状态更新后请重新导出并重启 MCP 服务。</p>
      <div className="actions">
        <button type="button" disabled={mcpBusy || busy} onClick={async () => {
          setMcpBusy(true); setMcpMessage('正在建立向量索引…')
          try { await buildMcpIndex(); setMcpMessage('完整向量索引已就绪，可以导出知识包') }
          catch (error) { setMcpMessage(error instanceof Error ? error.message : String(error)) }
          finally { setMcpBusy(false) }
        }}>建立完整向量索引</button>
        <button type="button" className="secondary" disabled={mcpBusy || busy} onClick={async () => {
          setMcpBusy(true); setMcpMessage('')
          try { await exportMcpKnowledgePackage(); setMcpMessage('知识包已导出') }
          catch (error) { setMcpMessage(error instanceof Error ? error.message : String(error)) }
          finally { setMcpBusy(false) }
        }}>导出 MCP 向量知识包</button>
      </div>
      {mcpMessage && <p role="status">{mcpMessage}</p>}
      <h2>演示数据</h2>
      <button type="button" className="secondary" onClick={handleSeed} disabled={busy || mcpBusy}>
        重置并写入演示数据
      </button>
      {seedMessage && <p>{seedMessage}</p>}
      <h2>模型用量</h2>
      {usage.length ? (
        <ul>
          {usage.map((record) => (
            <li key={record.id}>
              {new Date(record.ts).toLocaleString('zh-CN')} · {record.model} · {record.purpose} ·{' '}
              {record.totalTokens ?? '—'} tokens
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">暂无模型调用记录。仅记录计量信息，不含密钥。</p>
      )}
      <p className="muted">无价格配置时只显示用量，不估算费用。</p>
    </section>
  )
}
