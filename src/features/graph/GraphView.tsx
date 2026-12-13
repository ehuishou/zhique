import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import cytoscape, { type Core, type LayoutOptions } from 'cytoscape'
import { interval } from '@core/kt'
import { prerequisiteClosure } from '@core/kt'
import { prerequisiteGraph } from '@services/learning'
import { useLearningData } from '@services/use-learning'
import type { KnowledgeEdge, KnowledgeNode } from '@storage/types'
import { EDGE_STYLES, themeColor } from './edge-labels'
import CollapsibleSection from './CollapsibleSection'
import { graphLayout, separateOverlappingNodes } from './layouts'
import { fitGraph, focusNode, zoomTo } from './viewport'
import { Segmented, useToast } from '../ui'

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function GraphIcon({ name }: { name: 'minus' | 'plus' | 'fit' | 'reset' | 'download' | 'expand' }) {
  const d =
    name === 'minus'
      ? 'M3 8h10'
      : name === 'plus'
        ? 'M8 3v10M3 8h10'
        : name === 'fit'
          ? 'M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4'
          : name === 'reset'
            ? 'M3.2 8a4.8 4.8 0 1 0 1.5-3.5M2.5 2v3.2h3.2'
            : name === 'download'
              ? 'M8 2.5v8M4.6 7.2 8 10.6l3.4-3.4M3 13.2h10'
              : 'M6.2 2.2H2.2v4M9.8 13.8h4v-4M2.4 6l4-3.8M13.6 10l-4 3.8'
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

const LAYOUTS = [
  { value: 'cose', label: '力导向' },
  { value: 'breadthfirst', label: '层级' },
  { value: 'circle', label: '环形' },
  { value: 'grid', label: '网格' },
]

interface GraphViewProps {
  nodes: readonly KnowledgeNode[]
  edges: readonly KnowledgeEdge[]
  focusId?: string
  onFocus?: (nodeId: string) => void
}

export default function GraphView({ nodes, edges, focusId = '', onFocus }: GraphViewProps) {
  const data = useLearningData()
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const [layout, setLayout] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 900 ? 'circle' : 'breadthfirst',
  )
  const [typeFilter, setTypeFilter] = useState('')
  const [materialFilter, setMaterialFilter] = useState('')
  const [search, setSearch] = useState('')
  const [showPrereq, setShowPrereq] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [zoom, setZoom] = useState(1)
  const stageRef = useRef<HTMLDivElement>(null)
  const toast = useToast()

  const visibleNodes = useMemo(
    () =>
      nodes.filter((node) => {
        if (
          materialFilter &&
          !node.sourceChunkIds.some(
            (id) => data.chunks.find((c) => c.id === id)?.materialId === materialFilter,
          )
        ) {
          return false
        }
        return !search || node.name.toLowerCase().includes(search.toLowerCase())
      }),
    [nodes, materialFilter, search, data.chunks],
  )
  const visibleEdges = useMemo(
    () => edges.filter((edge) => !typeFilter || edge.type === typeFilter),
    [edges, typeFilter],
  )
  const focusRef = useRef(focusId)
  focusRef.current = focusId
  const fitCanvas = () => {
    const cy = cyRef.current
    if (cy) fitGraph(cy)
  }
  const resetView = () => {
    onFocus?.('')
    setShowPrereq(false)
    setSearch('')
    setMaterialFilter('')
    setTypeFilter('')
    cyRef.current?.elements().removeClass('faded active')
    fitCanvas()
  }
  const zoomBy = (factor: number) => {
    const cy = cyRef.current
    if (!cy) return
    zoomTo(cy, cy.zoom() * factor)
  }
  const exportPng = () => {
    const cy = cyRef.current
    if (!cy || !cy.elements().length) return
    const css = getComputedStyle(document.documentElement)
    const background = css.getPropertyValue('--surface').trim() || '#ffffff'
    const uri = cy.png({ full: true, scale: 2, bg: background })
    const link = document.createElement('a')
    link.href = uri
    link.download = `知识图谱-${new Date().toISOString().slice(0, 10)}.png`
    link.click()
    toast('已导出 2× PNG')
  }
  const toggleFullscreen = () => {
    const stage = stageRef.current
    if (!stage) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void stage.requestFullscreen?.()
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const cy = cyRef.current
      if (!cy) return
      if (event.key === 'f') {
        event.preventDefault()
        fitGraph(cy)
      } else if (event.key === '0') {
        event.preventDefault()
        zoomTo(cy, 1)
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault()
        zoomTo(cy, cy.zoom() * 1.25)
      } else if (event.key === '-') {
        event.preventDefault()
        zoomTo(cy, cy.zoom() * 0.8)
      } else if (event.key === 'c' && focusRef.current) {
        event.preventDefault()
        focusNode(cy, focusRef.current)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    setShowPrereq(false)
  }, [focusId])
  const onFocusRef = useRef(onFocus)
  onFocusRef.current = onFocus

  useEffect(() => {
    if (!containerRef.current) return
    try {
      const css = getComputedStyle(document.documentElement)
      const palette = {
        nodeFill: themeColor(css, '--node-fill', '#e6ede6'),
        nodeStroke: themeColor(css, '--node-stroke', '#2f4f3e'),
        nodeInk: themeColor(css, '--node-ink', '#1a1f1c'),
        onForest: themeColor(css, '--on-forest', '#ffffff'),
        edgeTextBg: themeColor(css, '--surface', '#ffffff'),
        edge: Object.fromEntries(
          Object.entries(EDGE_STYLES).map(([type, style]) => [
            type,
            themeColor(css, style.cssVar, style.fallback),
          ]),
        ) as Record<string, string>,
      }
      const sortedNodes = [...visibleNodes].sort(
        (a, b) => a.name.localeCompare(b.name, 'zh-CN') || a.id.localeCompare(b.id),
      )
      const columns = Math.max(1, Math.ceil(Math.sqrt(sortedNodes.length)))
      const cy = cytoscape({
        container: containerRef.current,
        elements: [
          ...sortedNodes.map((node, i) => ({
            data: {
              id: node.id,
              name: node.name.length > 48 ? node.name.slice(0, 47) + '…' : node.name,
            },
            position: { x: (i % columns) * 240, y: Math.floor(i / columns) * 140 },
          })),
          ...visibleEdges
            .filter(
              (edge) =>
                visibleNodes.some((n) => n.id === edge.src) &&
                visibleNodes.some((n) => n.id === edge.dst),
            )
            .map((edge) => ({
              data: {
                id: edge.id,
                source: edge.src,
                target: edge.dst,
                type: edge.type,
                label: EDGE_STYLES[edge.type]?.label ?? edge.type,
              },
            })),
        ],
        style: [
          {
            selector: 'node',
            style: {
              label: 'data(name)',
              'background-color': palette.nodeFill,
              'border-color': palette.nodeStroke,
              'border-width': 1,
              'text-valign': 'center',
              'text-halign': 'center',
              'font-size': 13,
              color: palette.nodeInk,
              width: 'label',
              height: 'label',
              'text-wrap': 'wrap',
              'text-max-width': '180px',
              'text-overflow-wrap': 'anywhere',
              'min-width': '88px',
              'min-height': '32px',
              shape: 'round-rectangle',
              padding: '12px',
              'transition-property': 'opacity, background-color, border-color',
              'transition-duration': 150,
            },
          },
          {
            selector: 'edge',
            style: {
              'curve-style': 'bezier',
              width: 2,
              'target-arrow-shape': 'triangle',
              'font-size': 11,
              color: palette.nodeInk,
              'text-background-color': palette.edgeTextBg,
              'text-background-opacity': 0.86,
              'text-background-padding': '2px',
              label: 'data(label)',
              'text-rotation': 'autorotate',
            },
          },
          ...Object.entries(EDGE_STYLES).map(([type, style]) => ({
            selector: `edge[type = "${type}"]`,
            style: {
              'line-color': palette.edge[type],
              'target-arrow-color': palette.edge[type],
              'line-style': style.line,
            },
          })),
          { selector: 'edge.active', style: { label: 'data(label)', 'z-index': 2 } },
          { selector: '.faded', style: { opacity: 0.15 } },
          {
            selector: '.active',
            style: {
              'background-color': palette.nodeStroke,
              color: palette.onForest,
              'border-width': 2,
            },
          },
        ],
        layout: { name: 'preset' },
        minZoom: 0.2,
        maxZoom: 2.5,
        wheelSensitivity: 0.25,
      })
      cyRef.current = cy
      let frame = 0
      let disposed = false
      let ready = false
      let canvasWidth = 0
      let canvasHeight = 0
      const updateViewport = () => {
        if (disposed || !ready) return
        cy.resize()
        if (focusRef.current) focusNode(cy, focusRef.current, false)
        else fitGraph(cy)
      }
      const scheduleViewport = () => {
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(updateViewport)
      }
      cy.one('layoutstop', () => {
        separateOverlappingNodes(cy.nodes())
        ready = true
        scheduleViewport()
      })
      // Only prerequisite edges define hierarchy; other relations remain visible.
      const layoutElements =
        layout === 'breadthfirst'
          ? cy.nodes().union(cy.edges('[type = "prerequisite"]'))
          : cy.elements()
      layoutElements
        .layout({
          ...graphLayout(layout),
          animate: !prefersReducedMotion(),
          animationDuration: 320,
          animationEasing: 'ease-in-out',
        } as unknown as LayoutOptions)
        .run()
      const observer =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(() => {
              const { clientWidth: width, clientHeight: height } = containerRef.current!
              if (width > 0 && height > 0 && (width !== canvasWidth || height !== canvasHeight)) {
                canvasWidth = width
                canvasHeight = height
                scheduleViewport()
              }
            })
          : null
      observer?.observe(containerRef.current)
      // Font metrics can change after the first layout, especially with Chinese labels.
      void document.fonts?.ready.then(() => {
        if (disposed) return
        separateOverlappingNodes(cy.nodes())
        scheduleViewport()
      })
      setUnavailable(false)
      cy.on('zoom', () => setZoom(cy.zoom()))
      setZoom(cy.zoom())
      cy.on('mouseover', 'node', (event) => {
        if (focusRef.current) return
        cy.elements().addClass('faded')
        event.target.closedNeighborhood().removeClass('faded').addClass('active')
      })
      cy.on('mouseout', 'node', () => {
        if (focusRef.current) return
        cy.elements().removeClass('faded active')
      })
      cy.on('tap', 'node', (event) => {
        onFocusRef.current?.(focusRef.current === event.target.id() ? '' : event.target.id())
      })
      cy.on('tap', (event) => {
        if (event.target === cy) onFocusRef.current?.('')
      })
      return () => {
        disposed = true
        cancelAnimationFrame(frame)
        observer?.disconnect()
        cy.stop()
        cy.destroy()
        cyRef.current = null
      }
    } catch {
      setUnavailable(true)
    }
  }, [visibleNodes, visibleEdges, layout])

  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    cy.elements().removeClass('faded active')
    if (!focusId) {
      fitGraph(cy)
      return
    }
    const node = cy.getElementById(focusId)
    if (!node.length) return
    cy.elements().addClass('faded')
    if (showPrereq) {
      const closure = prerequisiteClosure(focusId, prerequisiteGraph(edges))
      const ids = new Set([focusId, ...closure])
      const chain = cy.nodes().filter((node) => ids.has(node.id()))
      chain.removeClass('faded').addClass('active')
      cy.edges()
        .filter(
          (edge) =>
            ids.has(edge.source().id()) &&
            ids.has(edge.target().id()) &&
            edge.data('type') === 'prerequisite',
        )
        .removeClass('faded')
        .addClass('active')
    } else {
      node.closedNeighborhood().removeClass('faded').addClass('active')
    }
    focusNode(cy, focusId)
  }, [focusId, showPrereq, edges, layout, visibleNodes, visibleEdges])

  const focus = nodes.find((node) => node.id === focusId)
  const mastery = focus ? data.mastery.find((m) => m.nodeId === focus.id) : null
  const masteryInterval = mastery
    ? interval(Math.max(1, mastery.alpha), Math.max(1, mastery.beta))
    : null

  return (
    <div className="panel graph-panel">
      <div className="graph-toolbar">
        <Segmented label="图谱布局" value={layout} onChange={setLayout} options={LAYOUTS} />
        <label className="graph-search">
          <span className="visually-hidden">搜索知识点</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索知识点"
          />
        </label>
        <div className="graph-zoom" role="group" aria-label="视图缩放">
          <button
            type="button"
            className="icon-button"
            onClick={() => zoomBy(0.8)}
            aria-label="缩小"
            data-tip="缩小（−）"
          >
            <GraphIcon name="minus" />
          </button>
          <button
            type="button"
            className="graph-zoom-value"
            onClick={() => {
              const cy = cyRef.current
              if (cy) zoomTo(cy, 1)
            }}
            data-tip="缩放到 100%"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => zoomBy(1.25)}
            aria-label="放大"
            data-tip="放大（+）"
          >
            <GraphIcon name="plus" />
          </button>
        </div>
        <div className="graph-toolbar-actions">
          <button type="button" className="secondary" onClick={fitCanvas} data-tip="适应画布（F）">
            <GraphIcon name="fit" />
            <span className="btn-label">适应画布</span>
          </button>
          <button type="button" className="secondary" onClick={resetView} data-tip="重置筛选与视图">
            <GraphIcon name="reset" />
            <span className="btn-label">重置</span>
          </button>
          <button
            type="button"
            className="secondary"
            onClick={exportPng}
            data-tip="导出 2 倍分辨率 PNG"
          >
            <GraphIcon name="download" />
            <span className="btn-label">导出</span>
          </button>
          <button
            type="button"
            className="secondary icon-only"
            onClick={toggleFullscreen}
            aria-label="全屏查看图谱"
            data-tip="全屏（Esc 退出）"
          >
            <GraphIcon name="expand" />
          </button>
        </div>
      </div>
      <CollapsibleSection
        title="定位与筛选"
        summary={`${visibleNodes.length}/${nodes.length} 个知识点`}
      >
        <div className="button-row graph-controls">
          <label>
            定位
            <select
              value={focusId}
              onChange={(event) => {
                onFocus?.(event.target.value)
              }}
            >
              <option value="">选择知识点</option>
              {nodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            资料
            <select
              value={materialFilter}
              onChange={(event) => setMaterialFilter(event.target.value)}
            >
              <option value="">全部</option>
              {data.materials.map((material) => (
                <option key={material.id} value={material.id}>
                  {material.filename}
                </option>
              ))}
            </select>
          </label>
          <label>
            关系
            <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
              <option value="">全部</option>
              {Object.entries(EDGE_STYLES).map(([type, style]) => (
                <option key={type} value={type}>
                  {style.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </CollapsibleSection>
      <div className="graph-legend">
        {Object.entries(EDGE_STYLES).map(([type, style]) => (
          <span key={type}>
            <span
              className="legend-swatch"
              aria-hidden="true"
              style={{
                borderTop: `2px ${style.line} var(${style.cssVar}, ${style.fallback})`,
                height: 0,
              }}
            />
            {style.label}
          </span>
        ))}
      </div>
      <div className="graph-stage" ref={stageRef}>
        <div
          ref={containerRef}
          className="graph-canvas"
          role="img"
          aria-label={`知识关系图：显示 ${visibleNodes.length} / ${nodes.length} 个知识点，逐条关系见关系列表`}
        />
        {visibleNodes.length === 0 && (
          <div className="graph-empty" role="status">
            <p>当前筛选没有匹配知识点。</p>
            <button type="button" className="secondary" onClick={resetView}>
              显示完整图谱
            </button>
          </div>
        )}
      </div>
      <p className="graph-hint muted">
        点击节点聚焦并查看详情，再次点击或点空白处恢复；悬停高亮邻接关系。快捷键：
        <kbd>F</kbd> 适应 · <kbd>0</kbd> 100% · <kbd>+</kbd>
        <kbd>−</kbd> 缩放 · <kbd>C</kbd> 居中当前节点。
      </p>
      {unavailable && (
        <div>
          {visibleNodes.map((node) => (
            <button
              className="secondary"
              key={node.id}
              onClick={() => onFocus?.(focusId === node.id ? '' : node.id)}
            >
              {node.name}
            </button>
          ))}
        </div>
      )}
      {focus && (
        <div className="notice">
          <h3>{focus.name}</h3>
          <p>{focus.desc}</p>
          <p className="muted">出处：{data.source(focus.sourceChunkIds)}</p>
          {mastery && masteryInterval && (
            <p className="muted">
              掌握区间：{masteryInterval[0].toFixed(2)}–{masteryInterval[1].toFixed(2)}（90%） ·
              证据 {mastery.evidenceN} 条
            </p>
          )}
          <div className="button-row">
            <button className="secondary" onClick={() => setShowPrereq(!showPrereq)}>
              {showPrereq ? '收起先修链' : '查看先修链'}
            </button>
            <Link className="button-link" to={`/practice?node=${focus.id}`}>
              进入练习
            </Link>
            <Link to={`/diagnosis`}>复习建议</Link>
          </div>
        </div>
      )}
    </div>
  )
}
