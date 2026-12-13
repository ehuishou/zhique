/** Browser-independent lexical retrieval. Offsets always address the original page text. */

/** 检索片段：偏移量始终指向原始页文本，页级出处不变。 */
export interface Passage {
  id: string
  courseId: string
  materialId: string
  sourceChunkId: string
  pageNo: number
  startOffset: number
  endOffset: number
  text: string
  contentHash: string
}

export interface RetrievalHit extends Passage {
  score: number
}

export interface RetrieveScope {
  courseId?: string
  materialId?: string
}

/** FNV-1a 32 位内容哈希（纯函数，用于片段内容版本标识）。 */
export function contentHash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16)
}

/** 中英文混合分词：英文按词，中文按二元字组（bigram）。 */
export function terms(text: string): string[] {
  const normalized = text.normalize('NFKC').toLowerCase()
  const result: string[] = normalized.match(/[a-z0-9_]+/g) ?? []
  for (const run of normalized.match(/[㐀-鿿]+/g) ?? []) {
    if (run.length === 1) result.push(run)
    for (let i = 0; i < run.length - 1; i++) result.push(run.slice(i, i + 2))
  }
  return result
}

interface ChunkLike {
  id: string
  materialId: string
  pageNo: number
  text: string
}

/** 页内重叠分块：800 字符窗口、680 字符步长（120 字符重叠），原始页文本保持不变。 */
export function splitPassages(chunks: readonly ChunkLike[], courseId = ''): Passage[] {
  const result: Passage[] = []
  for (const chunk of chunks) {
    for (let start = 0; start < chunk.text.length; start += 680) {
      const end = Math.min(start + 800, chunk.text.length)
      const text = chunk.text.slice(start, end)
      if (text.trim()) {
        result.push({
          id: `${chunk.id}:${start}`,
          courseId,
          materialId: chunk.materialId,
          sourceChunkId: chunk.id,
          pageNo: chunk.pageNo,
          startOffset: start,
          endOffset: end,
          text,
          contentHash: contentHash(text),
        })
      }
      if (end === chunk.text.length) break
    }
  }
  return result
}

/**
 * BM25 关键词检索（中文二元字组 + 英文词）。
 * 先按课程/资料限定范围，再取 Top-K；同页内区间重叠的命中只保留最高分一条。
 * score 是相关度，不是置信度。
 */
export function retrieve(
  query: string,
  passages: readonly Passage[],
  limit = 6,
  scope?: RetrieveScope,
): RetrievalHit[] {
  const scoped = passages.filter(
    (p) =>
      (!scope?.courseId || p.courseId === scope.courseId) &&
      (!scope?.materialId || p.materialId === scope.materialId),
  )
  const q = [...new Set(terms(query))]
  if (!q.length || !scoped.length) return []
  const documents = scoped.map((p) => {
    const tokens = terms(p.text)
    const counts = new Map<string, number>()
    for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1)
    return { p, counts, length: tokens.length }
  })
  const avg = documents.reduce((sum, d) => sum + d.length, 0) / documents.length || 1
  const df = new Map(q.map((t) => [t, documents.filter((d) => d.counts.has(t)).length]))
  const scored = documents
    .map(({ p, counts, length }) => ({
      ...p,
      score: q.reduce((sum, t) => {
        const tf = counts.get(t) ?? 0
        const n = df.get(t) ?? 0
        return (
          sum +
          (Math.log(1 + (documents.length - n + 0.5) / (n + 0.5)) * tf * 2.2) /
            (tf + 1.2 * (0.25 + (0.75 * length) / avg))
        )
      }, 0),
    }))
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  const selected: RetrievalHit[] = []
  for (const hit of scored) {
    const overlapped = selected.some(
      (s) =>
        s.sourceChunkId === hit.sourceChunkId &&
        hit.startOffset < s.endOffset &&
        hit.endOffset > s.startOffset,
    )
    if (!overlapped) selected.push(hit)
    if (selected.length >= Math.max(0, limit)) break
  }
  return selected.slice(0, Math.max(0, limit))
}
/** 余弦相似度；任一向量为零向量或维度为空时返回 0。 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const length = Math.min(a.length, b.length)
  if (!length) return 0
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < length; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  if (!na || !nb) return 0
  return dot / Math.sqrt(na * nb)
}

/**
 * 倒数排名融合（RRF）：合并多路检索结果，按权重 1/(k+名次) 累加。
 * 分数按本次最高分归一化到 (0, 1]，便于与关键词检索结果一起展示。
 */
export function reciprocalRankFusion<T extends { id: string }>(
  lists: readonly (readonly T[])[],
  k = 60,
): (T & { score: number })[] {
  const scores = new Map<string, number>()
  const items = new Map<string, T>()
  for (const list of lists) {
    list.forEach((item, index) => {
      if (!items.has(item.id)) items.set(item.id, item)
      scores.set(item.id, (scores.get(item.id) ?? 0) + 1 / (k + index + 1))
    })
  }
  const max = Math.max(0, ...scores.values())
  return [...items.values()]
    .map((item) => ({ ...item, score: max ? (scores.get(item.id) ?? 0) / max : 0 }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}
