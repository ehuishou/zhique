import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { GroundedAnswer } from '@services/rag'
import { useLearningData } from '@services/use-learning'
import type { DomainEvent, RagCacheRecord } from '@storage/types'

const labels: Record<string, string> = {
  material_ingested: '资料导入',
  graph_built: '知识图谱构建',
  attempt_recorded: '练习作答',
  diagnosis_created: '诊断生成',
  mastery_updated: '掌握度更新',
  plan_written: '学习计划生成',
  seed_performed: '示例数据初始化',
  snapshot_imported: '数据快照导入',
}
const dateTime = (ts: number) =>
  new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(ts)
function payloadOf(event: DomainEvent): Record<string, unknown> {
  return event.payload && typeof event.payload === 'object'
    ? (event.payload as Record<string, unknown>)
    : {}
}
function describe(event: DomainEvent) {
  const p = payloadOf(event)
  if (event.type === 'attempt_recorded') {
    const a = p.attempt as Record<string, unknown> | undefined
    const item = p.item as Record<string, unknown> | undefined
    const changes = p.changes as Array<Record<string, unknown>> | undefined
    const result = a?.correct ? '正确 / 自评掌握' : '需要复习'
    return (
      <>
        <p>
          <strong>{String(item?.stem ?? '练习作答')}</strong>
        </p>
        <p>
          结果：{result} · 耗时 {Math.round(Number(a?.latencyMs ?? 0) / 1000)} 秒 · 信心{' '}
          {Math.round(Number(a?.confidence ?? 0) * 100)}%
        </p>
        {changes?.map((c, i) => {
          const before = c.before as Record<string, unknown>
          const after = c.after as Record<string, unknown>
          return (
            <p key={i}>
              掌握证据：{String(before.evidenceN)} → {String(after.evidenceN)} 次；复习间隔{' '}
              {String(before.stability)} → {String(after.stability)} 天
            </p>
          )
        })}
        <details>
          <summary>查看作答内容</summary>
          <p>你的答案：{String(a?.answer ?? '—')}</p>
          <p>参考答案：{String(item?.answer ?? '—')}</p>
        </details>
      </>
    )
  }
  if (event.type === 'graph_built')
    return (
      <p>
        新增 {String(p.newNodeCount ?? 0)} 个知识点 · 方法：{String(p.method ?? '—')}
      </p>
    )
  if (event.type === 'diagnosis_created') {
    const d = p.diagnosis as Record<string, unknown> | undefined
    return (
      <>
        <p>{String(d?.errorType ?? '已记录诊断')}</p>
        <p>{String(d?.evidence ?? '尚无更多证据')}</p>
      </>
    )
  }
  if (event.type === 'plan_written') {
    const plan = p as Record<string, unknown>
    const allocations = plan.allocations as Array<Record<string, unknown>> | undefined
    return (
      <>
        <p>
          目标日期：{String(plan.date ?? '—')} · 每日 {String(plan.dailyMinutes ?? '—')} 分钟
        </p>
        <p>{String(plan.rationale ?? '')}</p>
        <ul>
          {allocations?.map((a, i) => (
            <li key={i}>
              {String(a.activity ?? a.nodeId)}：{Math.round(Number(a.minutes ?? 0))} 分钟
            </li>
          ))}
        </ul>
      </>
    )
  }
  if (event.type === 'material_ingested')
    return <p>{String(p.filename ?? p.materialName ?? '已导入资料')}</p>
  return <pre className="replay-payload">{JSON.stringify(event.payload, null, 2)}</pre>
}
export default function ReplayPage() {
  const data = useLearningData()
  const [filter, setFilter] = useState('all')
  const [cursor, setCursor] = useState(0)
  const [ragRecords, setRagRecords] = useState<RagCacheRecord[]>([])
  useEffect(() => {
    let active = true
    import('@storage/repositories/rag-cache')
      .then(({ ragCacheRepository }) => ragCacheRepository.recent(10))
      .then((records) => {
        if (active) setRagRecords(records)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])
  const shown = useMemo(
    () => [...data.events].reverse().filter((e) => filter === 'all' || e.type === filter),
    [data.events, filter],
  )
  const eventTypes = [...new Set(data.events.map((e) => e.type))]
  const selected = shown[cursor]
  function changeFilter(value: string) {
    setFilter(value)
    setCursor(0)
  }
  return (
    <section>
      <h1>学习回放</h1>
      <p className="page-intro">本机学习事件时间线。</p>
      {data.error && <p role="alert">{data.error}</p>}
      <div className="panel replay-controls">
        <label>
          事件类型
          <select value={filter} onChange={(e) => changeFilter(e.target.value)}>
            <option value="all">全部事件</option>
            {eventTypes.map((t) => (
              <option key={t} value={t}>
                {labels[t] ?? t}
              </option>
            ))}
          </select>
        </label>
        <span>{shown.length ? `${cursor + 1} / ${shown.length}` : '0 条记录'}</span>
        <div className="button-row">
          <button
            className="secondary"
            disabled={cursor <= 0}
            onClick={() => setCursor(cursor - 1)}
          >
            ← 较新
          </button>
          <button
            className="secondary"
            disabled={cursor >= shown.length - 1}
            onClick={() => setCursor(cursor + 1)}
          >
            较旧 →
          </button>
        </div>
      </div>
      {data.loading ? (
        <p>读取学习事件…</p>
      ) : selected ? (
        <>
          <article className="panel replay-event">
            <time>{dateTime(selected.ts)}</time>
            <span className="badge">{labels[selected.type] ?? selected.type}</span>
            <h2>{labels[selected.type] ?? selected.type}</h2>
            {describe(selected)}
          </article>
          <h2>完整时间线</h2>
          <div className="replay-timeline">
            {shown.map((event, index) => (
              <button
                className={`replay-entry ${index === cursor ? 'active' : ''}`}
                key={event.id}
                onClick={() => setCursor(index)}
              >
                <time>{dateTime(event.ts)}</time>
                <strong>{labels[event.type] ?? event.type}</strong>
                <span>
                  {event.type === 'attempt_recorded'
                    ? String(
                        (payloadOf(event).attempt as Record<string, unknown> | undefined)?.correct
                          ? '正确'
                          : '需复习',
                      )
                    : ''}
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="panel">
          尚无学习事件。<Link to="/materials">导入资料</Link>、<Link to="/practice">开始练习</Link>
          或<Link to="/plan">生成计划</Link>后即可回顾。
        </div>
      )}
      <h2>RAG 生成记录</h2>
      {ragRecords.map((record) => (
        <details className="panel" key={record.key}>
          <summary>
            {record.question} · {new Date(record.createdAt).toLocaleString('zh-CN')}
          </summary>
          {(record.result as GroundedAnswer).statements?.map((statement, index) => (
            <p key={index}>
              {statement.text}
              <span className="muted">
                {' '}
                出处：
                {statement.citations
                  .map((id) => {
                    const passage = record.evidence.find((p) => p.id === id)
                    return passage ? `第 ${passage.pageNo} 页` : id
                  })
                  .join('、')}
              </span>
            </p>
          ))}
          {record.evidence.map((passage) => (
            <p className="muted" key={passage.id}>
              第 {passage.pageNo} 页：{passage.text}
            </p>
          ))}
        </details>
      ))}
      {!ragRecords.length && <p className="muted">暂无 RAG 生成记录。</p>}
    </section>
  )
}
