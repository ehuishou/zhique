/**
 * 关系类型的唯一来源：标签与线型固定，颜色走 CSS 变量，
 * 这样图谱画布和页面始终引用同一套色板。
 */
export const EDGE_STYLES = {
  prerequisite: {
    cssVar: '--edge-prerequisite',
    fallback: '#1f3a5f',
    line: 'solid',
    label: '先修',
  },
  contains: { cssVar: '--edge-contains', fallback: '#a9401c', line: 'solid', label: '包含' },
  related: { cssVar: '--edge-related', fallback: '#5a6b7c', line: 'dashed', label: '相关' },
  confusable: { cssVar: '--edge-confusable', fallback: '#8a6a12', line: 'dotted', label: '易混淆' },
} as const

export type EdgeType = keyof typeof EDGE_STYLES

const LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(EDGE_STYLES).map(([type, style]) => [type, style.label]),
)

/** 内部类型名转中文标签；未知类型回退为原值，避免界面出现空白 */
export function edgeLabel(type: string): string {
  return LABELS[type] ?? type
}

/** 从文档根节点读一个颜色令牌，取不到时回退到默认值 */
export function themeColor(styles: CSSStyleDeclaration, cssVar: string, fallback: string): string {
  return styles.getPropertyValue(cssVar).trim() || fallback
}
