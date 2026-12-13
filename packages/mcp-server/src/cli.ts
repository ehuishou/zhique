import { randomBytes } from 'node:crypto'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createKnowledgeServer, loadPackage } from './server.js'
import { createMcpHttpServer } from './http.js'

const args = process.argv.slice(2).filter((arg) => arg !== '--')
if (args[0] === 'token') {
  console.log(randomBytes(32).toString('base64url'))
  process.exit(0)
}
const path = args[0] ?? process.env.KNOWLEDGE_PACKAGE
if (!path)
  throw new Error(
    '用法: pnpm --filter @knowledge-loop/mcp-server start -- <知识包.json> [stdio|http]',
  )
const data = await loadPackage(path)
const normalize = (url: string) => url.replace(/\/+$/, '')
const embedUrl = normalize(process.env.EMBEDDING_BASE_URL ?? data.embedding.baseURL)
const embedModel = process.env.EMBEDDING_MODEL ?? data.embedding.model
if (embedUrl !== normalize(data.embedding.baseURL) || embedModel !== data.embedding.model)
  throw new Error('嵌入地址和模型必须与知识包一致；更换后请在网页重新索引并导出')
const apiKey = process.env.EMBEDDING_API_KEY
async function embed(text: string): Promise<number[]> {
  const response = await fetch(`${embedUrl}/embeddings`, {
    method: 'POST',
    signal: AbortSignal.timeout(30000),
    headers: {
      'content-type': 'application/json',
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ model: embedModel, input: text }),
  })
  if (!response.ok) throw new Error(`嵌入服务错误: ${response.status}`)
  const body = (await response.json()) as { data?: { embedding?: number[] }[] }
  const vector = body.data?.[0]?.embedding
  if (
    !Array.isArray(vector) ||
    vector.length !== data.embedding.dimension ||
    vector.some((n) => typeof n !== 'number' || !Number.isFinite(n)) ||
    !vector.some((n) => n !== 0)
  )
    throw new Error('嵌入服务返回无效向量或维度不符')
  return vector
}
const mode = args[1] ?? process.env.MCP_TRANSPORT ?? 'stdio'
if (mode === 'http') {
  const token = process.env.MCP_TOKEN
  if (!token) throw new Error('HTTP 模式必须设置 MCP_TOKEN。通过 start -- token 生成')
  const port = Number(process.env.PORT ?? 3333)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 必须为 1–65535')
  const host = process.env.HOST ?? '127.0.0.1'
  const origins = (process.env.MCP_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const server = createMcpHttpServer(data, embed, token, origins)
  server.on('error', (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  server.listen(port, host, () => console.error(`MCP HTTP listening on ${host}:${port}/mcp`))
} else if (mode === 'stdio')
  await createKnowledgeServer(data, embed).connect(new StdioServerTransport())
else throw new Error('transport 仅支持 stdio 或 http')
