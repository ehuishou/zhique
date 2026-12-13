import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { App } from '../src/app/App'
import { readSettings } from '../src/llm/settings'
afterEach(() => {
  localStorage.clear()
  window.history.replaceState({}, '', '/')
})
describe('页面交互', () => {
  it('设置保存并且密码字段不明文展示', () => {
    window.history.replaceState({}, '', '/settings')
    render(<App />)
    fireEvent.change(screen.getByLabelText('模型名称'), { target: { value: 'my-model' } })
    fireEvent.change(screen.getByLabelText('API Key'), { target: { value: 'test-key' } })
    fireEvent.click(screen.getByRole('button', { name: '保存设置' }))
    expect(readSettings().defaultModel).toBe('my-model')
    expect(screen.getByLabelText('API Key')).toHaveAttribute('type', 'password')
    expect(screen.getByRole('status')).toHaveTextContent('已保存')
  })
  it('未知地址显示恢复入口', () => {
    window.history.replaceState({}, '', '/missing')
    render(<App />)
    expect(screen.getByRole('heading', { name: '页面不存在' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回知识图谱' })).toHaveAttribute('href', '/graph')
  })
})
