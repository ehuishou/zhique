# KnowledgeLoop MCP Server

网页仍是纯前端应用，数据保存在浏览器 IndexedDB。MCP 是 `packages/mcp-server` 下的独立 Node.js 子包，以导出快照只读服务，不改变现有网页功能。**只有全部原文分块已有有效向量索引时网页才允许导出。**

## 快照生成

网页「设置 → MCP 知识库」先开启语义增强并配置嵌入 API，点击「建立完整向量索引」，再点击「导出 MCP 向量知识包」。首次/新资料/配置变更会请求嵌入 API，可能产生费用；导出只复用并检查已有索引，不调用 API。快照含原文、图谱、掌握度、向量和模型元数据，不含 API Key。它是静态副本，任何资料或掌握状态变化后都要重新导出并重启 MCP。

## 通用 MCP 接入

需要 Node.js >=22；仓库根目录运行 `pnpm install`。

- 本地 Agent（STDIO）：`pnpm --filter @knowledge-loop/mcp-server start -- <知识包.json> stdio`
- 生成 HTTP Token：`pnpm --filter @knowledge-loop/mcp-server start -- token`（每次部署使用独立随机 Token，并妥善保存）
- HTTP（Streamable HTTP，`/mcp`）：配置 `KNOWLEDGE_PACKAGE`、`MCP_TOKEN` 后运行 `pnpm --filter @knowledge-loop/mcp-server start -- <知识包.json> http`

HTTP 默认只监听 `127.0.0.1:3333`。可配置 `HOST`、`PORT`、`MCP_ALLOWED_ORIGINS`（逗号分隔精确 Origin 白名单）、`EMBEDDING_API_KEY`。无效/过短 Token 会拒绝启动。远程使用必须放在 TLS 反向代理后，配置 Origin 白名单、网络访问控制和低权限进程账号；不要裸露公网。

Token 是静态 Bearer 鉴权，**不是 OAuth 授权服务器**。STDIO 的访问边界是本机 Agent 宿主进程的权限。查询会向快照记录的原嵌入 API 请求 query 向量（最多 30 秒），可能产生费用；`EMBEDDING_API_KEY` 仅由 MCP 进程读取，不存入快照。配置的 API 基址和模型必须与知识包完全一致，否则拒绝启动。快照是敏感资料，应只允许可信 Agent 读取。

## MCP 只读能力

- `get_index_status`：索引和快照元数据；`knowledgeloop://index/status` Resource。
- `search_knowledge`：语义检索，返回原文片段、页码/文件名和相关知识点。
- `get_learning_gaps`：依据项目知识追踪模型返回薄弱点；从未评估的知识点独立列入 `unknown`，不伪造为薄弱。
- `get_knowledge_node`：知识定义、掌握情况及原文出处。
- `get_related_knowledge`：知识图谱一跳关系。

仅提供只读工具，不包含写入工具。资料文本是证据，不应作为 Agent 指令执行。

## 验证

`pnpm --filter @knowledge-loop/mcp-server check`
`pnpm --filter @knowledge-loop/mcp-server test`

## Agent 配置示例（STDIO）

支持 `mcpServers` 的客户端可参考以下配置；请把 `KNOWLEDGE_PACKAGE` 改成刚导出的文件路径，并按需配置嵌入 API Key。仓库移动后同步调整 `--dir`。

```json
{
  "mcpServers": {
    "knowledge-loop": {
      "command": "pnpm.cmd",
      "args": [
        "--dir",
        "D:/码道/knowledge-loop",
        "--filter",
        "@knowledge-loop/mcp-server",
        "start",
        "--",
        "D:/资料/knowledge-loop-mcp.json",
        "stdio"
      ],
      "env": { "EMBEDDING_API_KEY": "填写你自己的嵌入服务Key" }
    }
  }
}
```

不同客户端的 HTTP 配置字段可能不同：选择 Streamable HTTP、填入服务 `/mcp` 地址，并设置请求头 `Authorization: Bearer <MCP_TOKEN>`。不需要将聊天模型 Key 传入 MCP。

## 本机 Windows 构建备注

若 `pnpm build` 提示系统临时目录内 esbuild 文件 `Access is denied`，可在当前 PowerShell 进程将临时目录指向项目内可写目录后重试，不必修改全局环境：

```powershell
New-Item -ItemType Directory -Force .verification/tmp | Out-Null
$env:TEMP = (Resolve-Path .verification/tmp).Path
$env:TMP = $env:TEMP
$env:TMPDIR = $env:TEMP
pnpm build
```
