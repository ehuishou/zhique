import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLearningData } from '@services/use-learning'

const PAGES = [
  { to: '/graph', label: '知识图谱', hint: '图谱与关系' },
  { to: '/materials', label: '资料', hint: '导入与管理' },
  { to: '/diagnosis', label: '学习诊断', hint: '待复核线索' },
  { to: '/plan', label: '学习计划', hint: '今日安排' },
  { to: '/practice', label: '练习', hint: '抽查与核对' },
  { to: '/replay', label: '回放', hint: '事件时间线' },
  { to: '/settings', label: '设置', hint: '模型与数据' },
]

type Result = { key: string; kind: '页面' | '知识点'; label: string; hint: string; to: string }

export default function Palette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useLearningData()
  const navigate = useNavigate()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      setQuery('')
      setActive(0)
      dialog.showModal()
      window.setTimeout(() => inputRef.current?.focus(), 20)
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  const results = useMemo<Result[]>(() => {
    const q = query.trim().toLowerCase()
    const pages = PAGES.filter(
      (page) => !q || page.label.toLowerCase().includes(q) || page.hint.includes(q),
    ).map((page) => ({
      key: `page:${page.to}`,
      kind: '页面' as const,
      label: page.label,
      hint: page.hint,
      to: page.to,
    }))
    const nodes = data.nodes
      .filter((node) => !q || node.name.toLowerCase().includes(q) || node.desc.includes(q))
      .slice(0, q ? 8 : 5)
      .map((node) => ({
        key: `node:${node.id}`,
        kind: '知识点' as const,
        label: node.name,
        hint: node.desc,
        to: `/graph?focus=${encodeURIComponent(node.id)}`,
      }))
    return [...pages, ...nodes]
  }, [query, data.nodes])

  useEffect(() => {
    setActive((index) => Math.min(index, Math.max(0, results.length - 1)))
  }, [results.length])

  const run = (result: Result | undefined) => {
    if (!result) return
    onClose()
    navigate(result.to)
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => (index + 1) % Math.max(1, results.length))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => (index - 1 + results.length) % Math.max(1, results.length))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      run(results[active])
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="palette"
      aria-label="命令面板"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClose={onClose}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose()
      }}
    >
      <div className="palette-box">
        <label className="palette-search">
          <span className="visually-hidden">搜索页面或知识点</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索页面、知识点…"
            autoComplete="off"
          />
          <kbd>Esc</kbd>
        </label>
        <div className="palette-results" role="listbox" aria-label="搜索结果">
          {results.length === 0 && <p className="palette-empty">没有匹配项，换个关键词试试。</p>}
          {results.map((result, index) => (
            <button
              key={result.key}
              type="button"
              role="option"
              aria-selected={index === active}
              className={index === active ? 'palette-item is-active' : 'palette-item'}
              onMouseMove={() => setActive(index)}
              onClick={() => run(result)}
            >
              <span
                className={`palette-kind palette-kind-${result.kind === '页面' ? 'page' : 'node'}`}
              >
                {result.kind}
              </span>
              <span className="palette-label">{result.label}</span>
              <span className="palette-hint">{result.hint}</span>
            </button>
          ))}
        </div>
        <div className="palette-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> 选择
          </span>
          <span>
            <kbd>Enter</kbd> 打开
          </span>
          <span className="palette-foot-dim">{data.nodes.length} 个知识点已索引</span>
        </div>
      </div>
    </dialog>
  )
}
