/** 按段落拆成有长度上限的逻辑页；不依赖文件格式或浏览器。 */
export function textPages(text: string, limit = 6000): string[] {
  const pages: string[] = []
  let current = ''
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let remaining = paragraph
    while (remaining.length > limit) {
      if (current.trim()) pages.push(current.trim())
      current = ''
      pages.push(remaining.slice(0, limit))
      remaining = remaining.slice(limit)
    }
    if (current.length + remaining.length + 1 > limit) {
      if (current.trim()) pages.push(current.trim())
      current = ''
    }
    current += remaining + '\n'
  }
  if (current.trim()) pages.push(current.trim())
  return pages
}
