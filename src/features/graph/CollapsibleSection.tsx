import { useId, useState, type ReactNode } from 'react'
export default function CollapsibleSection({
  title,
  summary,
  count,
  defaultOpen = false,
  children,
}: {
  title: string
  summary?: string
  count?: number
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  return (
    <section className={open ? 'graph-section is-open' : 'graph-section'}>
      <h2 className="graph-section-heading">
        <button
          type="button"
          className="graph-section-toggle"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <span className="graph-section-title">
            {title}
            {typeof count === 'number' && <span className="graph-section-count">{count}</span>}
            {summary && <small>{summary}</small>}
          </span>
          <span className="graph-section-action">
            {open ? '收起' : '展开'}
            <i className="chevron" aria-hidden="true" />
          </span>
        </button>
      </h2>
      <div id={id} hidden={!open} className="graph-section-body">
        {children}
      </div>
    </section>
  )
}
