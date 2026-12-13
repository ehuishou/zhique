import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, open, rm, writeFile, unlink, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { splitPassages } from '../../../src/core/retrieval.ts'
import {
  createKnowledgeServer,
  validatePackage,
  loadPackage,
  type KnowledgePackage,
} from '../src/server.js'
import { createMcpHttpServer, validToken } from '../src/http.js'

function fixture(): KnowledgePackage {
  const chunks = [
    { id: 'c1', materialId: 'm1', pageNo: 1, text: '函数的定义与输入输出' },
    { id: 'c2', materialId: 'm1', pageNo: 2, text: '导数的定义与变化率' },
  ]
  const passages = splitPassages(chunks, 'course')
  return {
    format: 'knowledgeloop-mcp-knowledge',
    version: 1,
    createdAt: new Date().toISOString(),
    courseId: 'course',
    userId: 'user',
    embedding: { baseURL: 'https://example.test/v1', model: 'embedding', dimension: 2 },
    materials: [{ id: 'm1', courseId: 'course', filename: '数学.pdf', status: 'ready' }],
    chunks,
    nodes: ['n1', 'n2', 'n3'].map((id, i) => ({
      id,
      courseId: 'course',
      name: id,
      desc: '定义',
      bloom: 'understand',
      difficulty: 1,
      sourceChunkIds: [i ? 'c2' : 'c1'],
    })),
    edges: [
      { id: 'e1', courseId: 'course', src: 'n1', dst: 'n2', type: 'prerequisite', weight: 1 },
    ],
    mastery: [
      {
        userId: 'user',
        nodeId: 'n1',
        theta: -2,
        evidenceN: 3,
        lastSeen: Date.now(),
        nextReview: Date.now(),
      },
    ],
    passages,
    vectors: passages.map((p, i) => ({
      passageId: p.id,
      contentHash: p.contentHash,
      vector: i ? [0, 1] : [1, 0],
    })),
  }
}

test('完整索引可载入，无索引、部分索引、坏向量与旧片段均拒绝', () => {
  assert.equal(validatePackage(fixture()).passages.length, 2)
  const cases: ((d: KnowledgePackage) => void)[] = [
    (d) => {
      d.vectors = []
    },
    (d) => {
      d.vectors.pop()
    },
    (d) => {
      d.vectors[0].vector = [1]
    },
    (d) => {
      d.vectors[0].vector = [0, 0]
    },
    (d) => {
      d.vectors[0].vector = [Infinity, 0]
    },
    (d) => {
      d.vectors[0].contentHash = 'stale'
    },
    (d) => {
      d.passages[0].text = 'tampered'
    },
    (d) => {
      d.chunks[0].text = 'updated'
    },
    (d) => {
      d.passages[0].courseId = 'other'
    },
    (d) => {
      d.nodes[0].sourceChunkIds = ['missing']
    },
    (d) => {
      d.edges[0].dst = 'missing'
    },
    (d) => {
      d.mastery[0].userId = 'other'
    },
    (d) => {
      d.materials[0].courseId = 'other'
    },
    (d) => {
      d.materials.push(d.materials[0])
    },
    (d) => {
      d.vectors[1] = d.vectors[0]
    },
    (d) => {
      d.embedding.baseURL = 'file:///secret'
    },
    (d) => {
      d.embedding.baseURL = 'https://user:secret@example.test'
    },
  ]
  for (const mutate of cases) {
    const d = fixture()
    mutate(d)
    assert.throws(() => validatePackage(d))
  }
})

test('超大知识包在读取前拒绝', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kl-mcp-'))
  try {
    const path = join(dir, 'oversized.json'),
      file = await open(path, 'w')
    await file.truncate(256 * 1024 * 1024 + 1)
    await file.close()
    await assert.rejects(loadPackage(path), /256MB/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('通过官方 SDK 发现工具，区分未测与薄弱，检索出处和图谱', async () => {
  const server = createKnowledgeServer(fixture(), async () => [0, 1])
  const [a, b] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '1' })
  await server.connect(a)
  await client.connect(b)
  try {
    assert.equal((await client.listTools()).tools.length, 5)
    const call = async (name: string, args = {}) => {
      const result = await client.callTool({ name, arguments: args })
      assert.ok(!result.isError)
      return JSON.parse((result.content as { text: string }[])[0].text)
    }
    const gaps = await call('get_learning_gaps')
    assert.deepEqual(
      gaps.gaps.map((n: { id: string }) => n.id),
      ['n1'],
    )
    assert.deepEqual(
      gaps.unknown.map((n: { id: string }) => n.id),
      ['n2', 'n3'],
    )
    const search = await call('search_knowledge', { query: '导数' })
    assert.equal(search.hits[0].pageNo, 2)
    assert.equal(search.hits[0].filename, '数学.pdf')
    assert.equal((await call('get_related_knowledge', { nodeId: 'n1' })).nodes[0].id, 'n2')
    assert.equal(
      (await client.callTool({ name: 'get_knowledge_node', arguments: { nodeId: 'missing' } }))
        .isError,
      true,
    )
    assert.equal(
      (await client.readResource({ uri: 'knowledgeloop://index/status' })).contents.length,
      1,
    )
  } finally {
    await client.close()
    await server.close()
  }
})

test('HTTP Bearer 鉴权及独立多次 MCP 请求正常', async () => {
  const token = 'a'.repeat(43)
  assert.ok(validToken(`Bearer ${token}`, token))
  for (const header of [undefined, token, 'Bearer wrong', `Bearer ${token} `])
    assert.equal(validToken(header, token), false)
  assert.throws(() => createMcpHttpServer(fixture(), async () => [1, 0], 'short'))
  const server = createMcpHttpServer(fixture(), async () => [1, 0], token)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const url = new URL(`http://127.0.0.1:${address.port}/mcp`)
  const client = new Client({ name: 'http-test', version: '1' })
  try {
    assert.equal((await fetch(url)).status, 401)
    assert.equal(
      (
        await fetch(url, {
          headers: { authorization: `Bearer ${token}`, origin: 'https://untrusted.test' },
        })
      ).status,
      403,
    )
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    )
    assert.equal((await client.listTools()).tools.length, 5)
    assert.equal(
      (await client.callTool({ name: 'get_index_status', arguments: {} })).isError,
      undefined,
    )
    assert.equal(
      (await client.callTool({ name: 'get_learning_gaps', arguments: {} })).isError,
      undefined,
    )
  } finally {
    await client.close()
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('真实 CLI 子进程通过 STDIO 完成握手和工具调用', { timeout: 20000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kl-mcp-stdio-'))
  const path = join(dir, 'knowledge.json')
  const client = new Client({ name: 'stdio-test', version: '1' })
  try {
    await writeFile(path, JSON.stringify(fixture()))
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ['--import', 'tsx', 'src/cli.ts', path, 'stdio'],
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      stderr: 'pipe',
    })
    await client.connect(transport)
    assert.equal((await client.listTools()).tools.length, 5)
    const result = await client.callTool({ name: 'get_learning_gaps', arguments: {} })
    assert.ok(!result.isError)
    const gaps = JSON.parse((result.content as { text: string }[])[0].text)
    assert.equal(gaps.gaps[0].id, 'n1')
  } finally {
    await client.close()
    await unlink(path).catch(() => {})
    await rmdir(dir)
  }
})
