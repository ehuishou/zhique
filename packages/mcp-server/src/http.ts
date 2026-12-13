import { timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { createKnowledgeServer, type KnowledgePackage } from './server.js'

export function validToken(header: string | undefined, token: string): boolean {
  const match = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(header ?? '')
  if (!match || !token) return false
  const supplied = Buffer.from(match[1]),
    expected = Buffer.from(token)
  return supplied.length === expected.length && timingSafeEqual(supplied, expected)
}

export function createMcpHttpServer(
  data: KnowledgePackage,
  embed: (text: string) => Promise<number[]>,
  token: string,
  origins: string[] = [],
) {
  if (!/^[A-Za-z0-9_-]{32,}$/.test(token))
    throw new Error('MCP_TOKEN 至少需要 32 位，请使用 token 命令生成')
  return createServer(async (req, res) => {
    if (!validToken(req.headers.authorization, token)) {
      res.writeHead(401, { 'WWW-Authenticate': 'Bearer' })
      res.end('Unauthorized')
      return
    }
    if (req.headers.origin && !origins.includes(req.headers.origin)) {
      res.writeHead(403)
      res.end('Forbidden origin')
      return
    }
    if (req.url !== '/mcp') {
      res.writeHead(404)
      res.end()
      return
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' })
      res.end()
      return
    }
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    const mcp = createKnowledgeServer(data, embed)
    res.on('close', () => {
      void mcp.close().catch(() => {})
    })
    try {
      await mcp.connect(transport)
      await transport.handleRequest(req, res)
    } catch {
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' })
      if (!res.writableEnded)
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32603, message: 'MCP request failed' },
          }),
        )
      await mcp.close().catch(() => {})
    }
  })
}
