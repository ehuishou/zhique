import { Link } from 'react-router-dom'
import { interval } from '@core/kt'
import { useLearningData } from '@services/use-learning'
import ExplainButton from './ExplainButton'

import { db } from '@storage/db'

export default function DiagnosisPage() {
  const d = useLearningData()
  async function confirm(id: string) {
    const row = await db.diagnoses.get(id)
    if (row) await db.diagnoses.put({ ...row, confirmed: true })
  }
  const attemptsById = new Map(d.attempts.map((a) => [a.id, a])),
    itemsById = new Map(d.items.map((i) => [i.id, i]))
  const rows = [...d.diagnoses].sort(
    (a, b) => (attemptsById.get(b.attemptId)?.ts ?? 0) - (attemptsById.get(a.attemptId)?.ts ?? 0),
  )
  return (
    <section>
      <h1>学习诊断</h1>
      <p className="page-intro">基于实际作答的待核实线索。</p>
      <div className="summary-grid">
        <article className="panel">
          <strong>{d.attempts.length}</strong>
          <p>累计作答</p>
        </article>
        <article className="panel">
          <strong>{d.attempts.filter((a) => a.correct).length}</strong>
          <p>正确证据</p>
        </article>
        <article className="panel">
          <strong>{rows.filter((x) => !x.confirmed).length}</strong>
          <p>待复核线索</p>
        </article>
      </div>
      {d.nodes.length > 0 && (
        <>
          <div className="section-heading">
            <h2>知识点掌握</h2>
            <span className="badge">{d.nodes.length} 个</span>
          </div>
          <ul className="node-rows">
            {d.nodes.map((n) => {
              const m = d.mastery.find((x) => x.nodeId === n.id)
              const [lo, hi] = interval(Math.max(1, m?.alpha ?? 1), Math.max(1, m?.beta ?? 1))
              return (
                <li key={n.id}>
                  <span className="node-rows-name">{n.name}</span>
                  <span className="muted">{m?.evidenceN ?? 0} 次作答</span>
                  <span className="muted">
                    区间 {Math.round(lo * 100)}%–{Math.round(hi * 100)}%
                  </span>
                  <Link to={`/practice?node=${encodeURIComponent(n.id)}&mode=diagnostic`}>
                    诊断测验
                  </Link>
                </li>
              )
            })}
          </ul>
        </>
      )}
      <h2>诊断线索</h2>
      {rows.map((row) => {
        const a = attemptsById.get(row.attemptId),
          item = a ? itemsById.get(a.itemId) : undefined
        return (
          <article className="panel" key={row.id}>
            <span className="badge">
              {row.confirmed ? '已人工确认' : '规则假设 · 置信度未校准'}
            </span>
            <h3>{row.errorType}</h3>
            <p>{row.evidence}</p>
            {item && (
              <>
                <p>题目：{item.stem}</p>
                <p>回答：{a?.answer}</p>
                <p>来源：{d.source(item.sourceChunkIds)}</p>
              </>
            )}
            {row.confirmed && (
              <p>补充验证：{row.probeAttemptId ? `已记录 ${row.probeAttemptId}` : '尚未安排'}</p>
            )}{' '}
            {!row.confirmed && (
              <>
                <button className="secondary" onClick={() => void confirm(row.id)}>
                  我已检查此假设
                </button>
                {row.probeNodeId && (
                  <Link
                    to={`/practice?node=${encodeURIComponent(row.probeNodeId)}&mode=diagnostic&probe=${encodeURIComponent(row.id)}`}
                  >
                    安排补充测验验证 →
                  </Link>
                )}
              </>
            )}
            <ExplainButton
              question={`我在《数据库原理》的「${item ? (d.nodes.find((n) => n.id === item.nodeIds[0])?.name ?? '未知知识点') : '该知识点'}」相关题目上答错了（错误类型：${row.errorType}）。请结合资料解释可能的误解点。`}
            />
          </article>
        )
      })}
      {!rows.length && (
        <p>暂无错误作答线索。完成真实练习后，系统会在这里展示有证据边界的初步诊断。</p>
      )}
      {!d.nodes.length && (
        <div className="panel">
          先<Link to="/materials">导入资料</Link>并构建图谱。
        </div>
      )}
      <p className="muted">规则生成，仅供参考。</p>
    </section>
  )
}
