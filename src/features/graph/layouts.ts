import type { NodeCollection } from 'cytoscape'

// Keep layouts label-aware without adding another graph engine.
export function graphLayout(name: string) {
  const common = { name, animate: false, fit: true, padding: 36, nodeDimensionsIncludeLabels: true }
  switch (name) {
    case 'breadthfirst':
      return { ...common, directed: true, grid: true, spacingFactor: 1.3, avoidOverlap: true }
    case 'circle':
      return { ...common, avoidOverlap: true, spacingFactor: 1.15, startAngle: -Math.PI / 2 }
    case 'grid':
      return {
        ...common,
        avoidOverlap: true,
        avoidOverlapPadding: 36,
        condense: true,
        spacingFactor: 1.15,
      }
    default:
      return {
        ...common,
        name: 'cose',
        randomize: false,
        nodeRepulsion: () => 14000,
        idealEdgeLength: () => 150,
        nodeOverlap: 40,
        componentSpacing: 110,
        nestingFactor: 1.2,
        numIter: 1500,
        initialTemp: 160,
        coolingFactor: 0.95,
      }
  }
}

/** Keep label-sized nodes disjoint after any layout, including disconnected/cyclic graphs.
 * Move only colliding nodes to the right, retaining the layout's rows and hierarchy.
 * Bounding boxes include padding and labels, but exclude edges and their labels.
 */
export function separateOverlappingNodes(nodes: NodeCollection, gap = 28) {
  const placed: { x1: number; x2: number; y1: number; y2: number }[] = []
  const ordered = nodes
    .toArray()
    .sort(
      (a, b) =>
        a.position('y') - b.position('y') ||
        a.position('x') - b.position('x') ||
        a.id().localeCompare(b.id()),
    )
  const cy = ordered[0]?.cy()
  if (!cy) return
  cy.batch(() => {
    for (const node of ordered) {
      const box = node.boundingBox({ includeLabels: true, includeOverlays: false })
      let x1 = box.x1
      const width = box.w
      const row = placed
        .filter((other) => box.y1 < other.y2 + gap && box.y2 + gap > other.y1)
        .sort((a, b) => a.x1 - b.x1)
      for (const other of row) {
        if (x1 < other.x2 + gap && x1 + width + gap > other.x1) x1 = other.x2 + gap
      }
      if (x1 !== box.x1) node.position('x', node.position('x') + x1 - box.x1)
      placed.push({ x1, x2: x1 + width, y1: box.y1, y2: box.y2 })
    }
  })
}
