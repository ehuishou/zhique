import { useState } from 'react'
import { uuid } from '@core/utils'
import type { GraphDraft } from '@services/learning'
import type { EdgeType } from '@storage/types'
const labels = { prerequisite: '先修', contains: '包含', related: '相关', confusable: '易混淆' }
export default function EdgeEditor({
  draft,
  onChange,
}: {
  draft: GraphDraft
  onChange: (d: GraphDraft) => void
}) {
  const [src, setSrc] = useState(''),
    [dst, setDst] = useState(''),
    [type, setType] = useState<EdgeType>('prerequisite')
  return (
    <div className="panel">
      <h3>检查关系</h3>
      {draft.edges.map((e) => (
        <p key={e.id}>
          {draft.nodes.find((n) => n.id === e.src)?.name}
          {' → '}
          {draft.nodes.find((n) => n.id === e.dst)?.name} · {labels[e.type]}{' '}
          <button
            className="secondary"
            onClick={() => onChange({ ...draft, edges: draft.edges.filter((x) => x.id !== e.id) })}
          >
            移除此关系
          </button>
        </p>
      ))}
      <div className="form-row">
        <label>
          起点
          <select value={src} onChange={(e) => setSrc(e.target.value)}>
            <option value="">选择起点</option>
            {draft.nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          关系
          <select value={type} onChange={(e) => setType(e.target.value as EdgeType)}>
            {Object.entries(labels).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          终点
          <select value={dst} onChange={(e) => setDst(e.target.value)}>
            <option value="">选择终点</option>
            {draft.nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button
        disabled={
          !src ||
          !dst ||
          src === dst ||
          !draft.nodes.some((n) => n.id === src) ||
          !draft.nodes.some((n) => n.id === dst)
        }
        onClick={() =>
          onChange({
            ...draft,
            edges: [
              ...draft.edges,
              { id: uuid(), courseId: draft.nodes[0].courseId, src, dst, type, weight: 1 },
            ],
          })
        }
      >
        添加关系
      </button>
      <p className="muted">A 先修 → B 表示学习 B 前需要掌握 A。只添加资料明确支持的关系。</p>
    </div>
  )
}
