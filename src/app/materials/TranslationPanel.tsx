import { useEffect, useRef, useState } from 'react'
import { readSettings } from '../../llm/settings'
import {
  MAX_TRANSLATION_PARTS,
  translateDocument,
  TRANSLATION_LANGUAGES,
  translationParts,
  translationUnavailable,
} from '../../llm/translation'

export function TranslationPanel({
  text,
  filename,
  materialId,
}: {
  text: string
  filename: string
  materialId: string
}) {
  const [language, setLanguage] = useState<string>('简体中文')
  const [translated, setTranslated] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const [settings, setSettings] = useState(readSettings)
  const controller = useRef<AbortController | null>(null)
  const parts = translationParts(text)
  const unavailable = translationUnavailable(settings)
  const cacheKey = `knowledgeloop.translation.${materialId}.${language}`
  useEffect(() => {
    const refresh = () => setSettings(readSettings())
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      controller.current?.abort()
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  useEffect(() => {
    setError('')
    setProgress('')
    setTranslated([])
    try {
      const raw = localStorage.getItem(cacheKey)
      if (!raw) return
      const saved: unknown = JSON.parse(raw)
      if (!saved || typeof saved !== 'object') return
      const data = saved as Record<string, unknown>
      if (
        data.filename === filename &&
        data.source === text &&
        Array.isArray(data.parts) &&
        data.parts.length <= parts.length &&
        data.parts.every((part) => typeof part === 'string' && part.trim())
      ) {
        setTranslated(data.parts as string[])
      }
    } catch {
      /* 无法读取缓存时仍可重新翻译。 */
    }
  }, [cacheKey, filename, text, parts.length])
  async function start() {
    if (controller.current || !enabled) return
    const currentSettings = readSettings()
    setSettings(currentSettings)
    setBusy(true)
    setError('')
    setProgress('')
    const aborter = new AbortController()
    controller.current = aborter
    try {
      const result = await translateDocument({
        text,
        language,
        settings: currentSettings,
        completed: translated,
        signal: aborter.signal,
        onProgress: (completed, total) => {
          setTranslated(completed)
          setProgress(`已翻译 ${completed.length}/${total} 段…`)
          try {
            localStorage.setItem(
              cacheKey,
              JSON.stringify({ filename, source: text, parts: completed }),
            )
          } catch {
            setError('浏览器无法保存翻译进度；请下载已完成的译文。')
          }
        },
      })
      setTranslated(result)
      setProgress(`翻译完成，共 ${result.length} 段。`)
    } catch (cause) {
      setError(
        aborter.signal.aborted
          ? '翻译已取消，已完成的片段保留，可继续翻译。'
          : cause instanceof Error
            ? cause.message
            : '翻译失败',
      )
    } finally {
      controller.current = null
      setBusy(false)
    }
  }
  function reset() {
    setTranslated([])
    setProgress('')
    setError('')
    try {
      localStorage.removeItem(cacheKey)
    } catch {
      setError('无法清除本地翻译缓存')
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([translated.join('\n\n')], { type: 'text/plain;charset=utf-8' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = `${filename}.${language}.txt`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  if (!text.trim()) return null
  return (
    <details className="translation-panel">
      <summary>模型翻译（可选）</summary>
      <p className="field-hint">
        仅在主动开始后发送此资料的提取文本至已配置模型，可能产生 API
        费用。无需向量化或另配嵌入服务。
      </p>
      <label className="translation-toggle">
        <input
          type="checkbox"
          checked={enabled}
          disabled={!!unavailable}
          onChange={(event) => {
            setEnabled(event.target.checked)
            if (!event.target.checked) controller.current?.abort()
          }}
        />{' '}
        启用此资料的模型翻译
      </label>
      <div className="translation-controls">
        <label>
          目标语言{' '}
          <select
            value={language}
            disabled={busy}
            onChange={(event) => setLanguage(event.target.value)}
          >
            {TRANSLATION_LANGUAGES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={
            busy ||
            !enabled ||
            !!unavailable ||
            !parts.length ||
            parts.length > MAX_TRANSLATION_PARTS ||
            translated.length === parts.length
          }
          onClick={start}
        >
          {busy
            ? '翻译中…'
            : translated.length === parts.length
              ? '翻译已完成'
              : translated.length
                ? '继续翻译'
                : '开始翻译'}
        </button>
        {busy && (
          <button type="button" className="secondary" onClick={() => controller.current?.abort()}>
            取消翻译
          </button>
        )}
        {translated.length > 0 && (
          <>
            <button type="button" className="secondary" onClick={download}>
              下载{translated.length < parts.length ? '已完成的' : ''}译文
            </button>
            <button type="button" className="secondary" disabled={busy} onClick={reset}>
              清除译文 / 重新翻译
            </button>
          </>
        )}
      </div>
      {unavailable && (
        <p className="field-hint">{unavailable}。请在设置页配置并保存模型后开启翻译。</p>
      )}
      <p className="field-hint">
        共 {parts.length} 段，每段最多约 3,000 字符；首次完整翻译最多发起 {parts.length}{' '}
        次请求。原文不会被覆盖，译文缓存于本浏览器（不包含在学习快照中），可下载保存。翻译结果请结合原文核对。
      </p>
      {parts.length > MAX_TRANSLATION_PARTS && (
        <p className="notice error" role="alert">
          此资料超过单次 {MAX_TRANSLATION_PARTS} 段的翻译上限，请拆分资料后再翻译。
        </p>
      )}
      {progress && <p role="status">{progress}</p>}
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {translated.length > 0 && (
        <div className="translated-text" aria-label="翻译结果">
          {translated.map((part, index) => (
            <p key={index}>{part}</p>
          ))}
        </div>
      )}
    </details>
  )
}
