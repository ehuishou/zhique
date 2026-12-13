import { afterEach, describe, expect, it, vi } from 'vitest'
import { readSettings, writeSettings } from '../src/llm/settings'
afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})
describe('设置健壮性', () => {
  it.each(['null', '[]', '123', '{"baseURL":42,"defaultModel":false,"apiKey":{}}'])(
    '容错存储内容 %s',
    (raw) => {
      localStorage.setItem('knowledgeloop.llm.settings', raw)
      expect(readSettings().apiKey).toBe('')
      expect(typeof readSettings().baseURL).toBe('string')
    },
  )
  it('存储禁用时仍可读取默认值', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(readSettings().apiKey).toBe('')
  })
  it('保存失败给出明确错误', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(() =>
      writeSettings({ baseURL: 'https://example.test/v1', defaultModel: 'demo', apiKey: '' }),
    ).toThrow('无法保存')
  })
  it.each([
    'javascript:alert(1)',
    'https://user:pass@example.test',
    'https://example.test?key=secret',
  ])('拒绝无效地址 %s', (baseURL) => {
    expect(() => writeSettings({ baseURL, defaultModel: 'demo', apiKey: '' })).toThrow('HTTP(S)')
  })
})
