// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { clamp, uuid } from '../src/core/utils'

describe('core/utils', () => {
  it('uuid 返回不重复的合法 UUID 字符串', () => {
    const a = uuid()
    const b = uuid()
    expect(a).not.toBe(b)
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  })

  it('clamp 将数值限制在区间内', () => {
    expect(clamp(5, 0, 10)).toBe(5)
    expect(clamp(-1, 0, 10)).toBe(0)
    expect(clamp(11, 0, 10)).toBe(10)
  })
})
