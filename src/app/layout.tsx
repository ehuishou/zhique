import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { ToastProvider } from '@features/ui'
import Palette from '@features/palette/Palette'
const navItems = [
  { to: '/graph', label: '图谱', icon: '◈' },
  { to: '/materials', label: '资料', icon: '▤' },
  { to: '/diagnosis', label: '诊断', icon: '◎' },
  { to: '/plan', label: '计划', icon: '▦' },
  { to: '/practice', label: '练习', icon: '◇' },
  { to: '/replay', label: '回放', icon: '↺' },
  { to: '/settings', label: '设置', icon: '⚙' },
]
type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => unknown
}

export function Layout() {
  const [paletteOpen, setPaletteOpen] = useState(false)
  const navigate = useNavigate()
  const go = (to: string) => {
    const doc = document as ViewTransitionDocument
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!doc.startViewTransition || reduce) {
      navigate(to)
      return
    }
    doc.startViewTransition(() => {
      flushSync(() => navigate(to))
    })
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <ToastProvider>
      <div className="app-shell">
        <a className="skip-link" href="#main-content">
          跳到主要内容
        </a>
        <aside className="sidebar">
          <div className="brand">
            <span className="brand-mark">知</span>
            <div>
              <strong>知缺</strong>
              <span>KnowledgeLoop</span>
            </div>
          </div>
          <button
            type="button"
            className="palette-trigger"
            data-tip="打开命令面板（Ctrl K）"
            onClick={() => setPaletteOpen(true)}
          >
            <span>搜索或跳转</span>
            <kbd>Ctrl K</kbd>
          </button>
          <p className="nav-caption">学习工作台</p>
          <nav className="app-nav" aria-label="主导航">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={(event) => {
                  if (
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey ||
                    event.button !== 0
                  )
                    return
                  event.preventDefault()
                  go(item.to)
                }}
              >
                <span aria-hidden="true">{item.icon}</span>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-footer">
            <span className="status-dot" /> 本地学习空间<small>资料保存在当前浏览器</small>
          </div>
        </aside>
        <main className="app-main" id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
      {paletteOpen && <Palette open onClose={() => setPaletteOpen(false)} />}
    </ToastProvider>
  )
}
