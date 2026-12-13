# CONVENTIONS.md — 知缺 KnowledgeLoop 工程约定

## 分层与依赖方向（强制）

依赖方向必须是：

```
core  ←  agents / storage  →  features
```

| 目录            | 职责                                                                                                                      | 允许依赖                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `src/core/`     | 纯 TS 算法层，零依赖                                                                                                      | 仅 core 自身                         |
| `src/storage/`  | Dexie schema 与各表 repository                                                                                            | core                                 |
| `src/llm/`      | OpenAI 兼容 Provider 适配与结构化调用封装                                                                                 | core                                 |
| `src/agents/`   | 5 个 Agent（graph-builder / diagnostician / planner / quizzer / attributor），每个 = `prompt.ts` + `schema.ts` + `run.ts` | core、llm、storage（仅实体类型）     |
| `src/ingest/`   | pdf.js 解析与抽取流水线                                                                                                   | core                                 |
| `src/features/` | 图谱 / 练习 / 诊断 / 计划 / 回放 五个页面模块                                                                             | core、llm、storage、agents、fixtures |
| `src/app/`      | 路由、布局、设置页                                                                                                        | 所有层                               |
| `src/fixtures/` | 离线演示与测试桩数据                                                                                                      | core、storage（仅实体类型）          |

### 硬性规则

1. `features/` 之间禁止互相 import（跨 feature 目录）。
2. 任何 `fetch` 只允许出现在 `src/llm/` 与 `src/ingest/`。
3. `src/core/` 内禁止出现 `fetch` / `indexedDB` / `localStorage` / `document` / `window`，由 ESLint `no-restricted-globals` 强制。
4. 以上依赖方向由 `eslint.config.js` 中的自定义规则 `knowledgeloop/layer-imports` 强制，`pnpm lint` 失败即视为违规。

## 其它约定

- UUID 一律使用 `crypto.randomUUID()`（统一封装为 `@core/utils` 的 `uuid()`）。
- LLM API Key 只由用户在设置页填写并存 localStorage；禁止写入 Dexie、禁止进入构建产物。`scripts/check-secrets.mjs` 在每次 `pnpm build` 末尾扫描 `dist/`，出现 `sk-` 开头的字符串即构建失败。
- `.env.example` 只放默认模型名与 baseURL，不放 key。
- 测试统一使用 vitest + `@testing-library/react`，测试文件位于 `tests/`。
- 纯前端：不引后端、不引 Node 运行时依赖、不引图数据库；所有数据留在本机 IndexedDB。
- monorepo：根目录为当前应用，`pnpm-workspace.yaml` 预留 `packages/*` 供后续拆包；`pnpm-lock.yaml` 必须提交。
- 路径别名：`@core` `@storage` `@llm` `@agents` `@features`（定义于 `tsconfig.json` 与 `vite.config.ts`，须保持同步）。

## 可选 MCP 子包

根应用仍是纯前端，`packages/mcp-server` 是独立的 Node.js MCP 运行时，不能导入网页构建，也不能把 MCP 运行代码放入 `src/`。该子包不改变原有页面、IndexedDB 或学习闭环。网页显式建立向量索引并导出只读知识快照后，MCP 才可启动；检索查询需访问与快照同源、同模型的嵌入 API。快照不会自动同步，资料和学习状态变化后重新导出、重启服务。HTTP 模式须静态 Bearer Token 与 TLS 反代，不将其描述为 OAuth 服务。修改 MCP 子包需同时运行 `pnpm --filter @knowledge-loop/mcp-server check` 和 `pnpm --filter @knowledge-loop/mcp-server test`。
