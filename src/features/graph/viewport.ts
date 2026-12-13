import type { Core } from 'cytoscape'

export function fitGraph(cy: Core) {
  if (cy.destroyed() || !cy.elements().length) return
  cy.stop()
  cy.resize()
  const nodes = cy.nodes()
  const padding = nodes.length <= 3 ? 96 : 40
  cy.fit(cy.elements(), padding)
  // 小图不要被 fit 缩到看不清：给出可读下限，大图仍允许整体缩出
  const narrow = cy.width() < 560
  const minReadable = narrow ? 0.4 : nodes.length <= 24 ? 0.66 : 0.3
  const maxFit = 1.4
  const zoom = Math.min(maxFit, Math.max(minReadable, cy.zoom()))
  if (Math.abs(zoom - cy.zoom()) > 0.001) {
    cy.zoom(zoom)
    cy.center()
  }
}

export function zoomTo(cy: Core, zoom: number, animate = true) {
  if (cy.destroyed()) return
  const next = Math.min(cy.maxZoom(), Math.max(cy.minZoom(), zoom))
  cy.stop()
  const viewport = { zoom: next, center: { eles: cy.elements() } }
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (animate && !reduce) cy.animate(viewport, { duration: 180, easing: 'ease-in-out' })
  else {
    cy.zoom(next)
    cy.center()
  }
}

export function focusNode(cy: Core, id: string, animate = true) {
  if (cy.destroyed()) return
  const node = cy.getElementById(id)
  if (!node.length || !node.isNode()) return
  cy.stop()
  const box = node.boundingBox({ includeLabels: true, includeOverlays: false })
  const zoom = Math.min(
    1.6,
    (cy.width() - 96) / Math.max(box.w, 1),
    (cy.height() - 96) / Math.max(box.h, 1),
  )
  const viewport = { center: { eles: node }, zoom: Math.max(cy.minZoom(), zoom) }
  if (animate && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    cy.animate(viewport, { duration: 260 })
  } else {
    cy.zoom(viewport.zoom)
    cy.center(node)
  }
}
