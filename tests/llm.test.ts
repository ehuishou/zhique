import { beforeEach, describe, expect, it } from 'vitest'
import { readSettings, writeSettings } from '../src/llm/settings'

describe('llm/settings', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('未写入时返回默认值，apiKey 为空', () => {
    const settings = readSettings()
    expect(settings.apiKey).toBe('')
    expect(settings.baseURL).toContain('://')
    expect(settings.defaultModel.length).toBeGreaterThan(0)
  })

  it('写入后可读回', () => {
    writeSettings({
      baseURL: 'https://example.com/v1',
      defaultModel: 'demo-model',
      apiKey: 'demo-key',
    })
    const settings = readSettings()
    expect(settings.baseURL).toBe('https://example.com/v1')
    expect(settings.defaultModel).toBe('demo-model')
    expect(settings.apiKey).toBe('demo-key')
  })

  it('localStorage 中数据损坏时回退到默认值', () => {
    localStorage.setItem('knowledgeloop.llm.settings', 'not-json')
    expect(readSettings().apiKey).toBe('')
  })
})
