import { useState } from 'react'
import { Link } from 'react-router-dom'
import { retrieve, splitPassages } from '@core/retrieval'
import { generatePlan } from '@services/learning'
import { useLearningData } from '@services/use-learning'
import { useMemo } from 'react'
export default function PlanPage() {
  const d = useLearningData(),
    [minutes, setMinutes] = useState(30),
    [date, setDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  async function create() {
    setError('')
    setBusy(true)
    try {
      await generatePlan(minutes, new Date(`${date}T23:59:59`).getTime())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const plans = [...d.plans].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
  const passages = useMemo(
    () => splitPassages(d.chunks, d.materials[0]?.courseId ?? ''),
    [d.chunks, d.materials],
  )
  return (
    <section>
      <h1>学习计划</h1>
      <p className="page-intro">按每日时长与备考天数分配；旧计划保留并标记替代。</p>
      <div className="panel">
        <label>
          目标考试日期
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label>
          每日可用时长（5–600 分钟）
          <input
            type="number"
            min="5"
            max="600"
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
          />
        </label>
        <button disabled={busy || !d.nodes.length} onClick={() => void create()}>
          {busy ? '计算中…' : '生成并更新计划'}
        </button>
        {error && <p role="alert">{error}</p>}
        {!d.nodes.length && (
          <p>
            请先<Link to="/graph">构建知识图谱</Link>。
          </p>
        )}
      </div>
      {plans.map((plan) => (
        <article className="panel" key={plan.id}>
          <span className="badge">{plan.supersededBy ? '已被新计划替代' : '当前计划'}</span>
          <h2>
            考试日期 {plan.date} · 每日预算 {plan.dailyMinutes ?? '—'} 分钟 · 计划累计{' '}
            {Math.round(plan.allocations.reduce((sum, a) => sum + a.minutes, 0))} 分钟
          </h2>
          <p>{plan.rationale}</p>
          {plan.allocations.map((a, i) => (
            <div className="allocation" key={`${a.nodeId}-${i}`}>
              <p>
                <strong>{d.nodes.find((n) => n.id === a.nodeId)?.name ?? a.nodeId}</strong> · 累计{' '}
                {Math.round(a.minutes)} 分钟
              </p>
              <progress
                max={Math.max(1, ...plan.allocations.map((x) => x.minutes))}
                value={a.minutes}
              />
              <br />
              <Link to={`/practice?node=${encodeURIComponent(a.nodeId)}`}>练习该知识点 →</Link>
              {retrieve(d.nodes.find((n) => n.id === a.nodeId)?.name ?? '', passages, 2).map(
                (hit) => (
                  <p className="muted" key={hit.id}>
                    相关阅读：{d.materials.find((m) => m.id === hit.materialId)?.filename ?? hit.materialId}{' '}
                    · 第 {hit.pageNo} 页 · {hit.text.slice(0, 80)}…
                  </p>
                ),
              )}
            </div>
          ))}
        </article>
      ))}
      {!plans.length && !d.loading && <p>尚无计划。</p>}
    </section>
  )
}
