import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { App } from '../src/app/App'

describe('App', () => {
  it('渲染布局并默认跳转到图谱页', () => {
    render(<App />)
    expect(screen.getByText('知识图谱')).toBeInTheDocument()
    expect(screen.getByText('设置')).toBeInTheDocument()
  })
})
