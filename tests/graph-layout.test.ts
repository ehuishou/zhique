import cytoscape from 'cytoscape'
import { describe, expect, it } from 'vitest'
import { separateOverlappingNodes } from '../src/features/graph/layouts'

describe('思维导图布局防重叠', () => {
  it('布局后将标签相交的节点分开', () => {
    const cy = cytoscape({
      headless: true,
      layout: { name: 'preset' },
      elements: [
        { data: { id: 'a', name: '这是一个特别长的知识点标签一' }, position: { x: 0, y: 0 } },
        { data: { id: 'b', name: '这是一个特别长的知识点标签二' }, position: { x: 2, y: 0 } },
        { data: { id: 'c', name: '这是一个特别长的知识点标签三' }, position: { x: 0, y: 1 } },
      ],
      styleEnabled: true,
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(name)',
            width: 'label',
            height: 'label',
            padding: '14px',
            'text-wrap': 'wrap',
            'text-max-width': '160px',
          },
        },
      ],
    })
    try {
      separateOverlappingNodes(cy.nodes())
      const nodes = cy.nodes().toArray()
      const boxes = nodes.map((node) =>
        node.boundingBox({ includeLabels: true, includeOverlays: false }),
      )
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const horizontalGap = Math.max(boxes[i].x1 - boxes[j].x2, boxes[j].x1 - boxes[i].x2)
          const verticalGap = Math.max(boxes[i].y1 - boxes[j].y2, boxes[j].y1 - boxes[i].y2)
          expect(horizontalGap >= 28 || verticalGap >= 28).toBe(true)
        }
      }
    } finally {
      cy.destroy()
    }
  })
})
