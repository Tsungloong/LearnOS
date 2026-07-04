# LearnOS 后端实施计划

只读规划，未写文件。`.context/` 不存在；本计划基于 `.ccg/tasks/learnos-education-refactor/analysis.md` 与现有代码结构制定。后端采用方案 A：最小改动、保留协议兼容、优先补齐 sources API。

**架构决策**

- sources API 放在 `plugins/education-core` 内，通过现有 plugin route proxy 暴露为 `/api/plugins/education-core/sources...`，不改主 `server/index.ts` 路由表。
- 文件 ingest 复用 `/api/upload` 与 session-file registry；sources API 不接受任意本地路径，避免越权读取。
- MVP 使用文件型 registry：`ctx.dataDir/students/{studentId}/sources/{sourceId}/metadata.json` + `chunks.json`。先不引入 SQLite/vector DB。
- 搜索先做本地 chunk TF scoring；citation anchor 设计保持可升级到页码、段落、向量检索。
- Hana 协议/存储键不重命名，只清理 L1 用户可见品牌，并加 L2 LearnOS 别名。

---

## Layer 1：无依赖，可并行

### L1-1 API 契约先行

**目标文件**

- Create: `shared/learnos-sources.ts`
- Modify: `tsconfig.test.json` 或现有 TS include 配置，仅当 shared 新文件未被覆盖时

**具体改动**

- 定义 sources API 的请求/响应、source metadata、chunk、citation anchor、search result、`/learnos/turn` source 扩展类型。
- 前端 Claude 只依赖这个 shared contract 并行开发。
- 保持字段可选兼容：`sourceIds`、`sourceRefs` 不传时现有 `/learnos/turn` 行为不变。

**预估改动**

- 120-180 行

**风险**

- 低

**验证命令**

```bash
npm run typecheck
```

---

### L1-2 plugin context 暴露只读 session-file 查询

**目标文件**

- Modify: `core/plugin-context.ts`
- Modify: `core/engine.ts`
- Test: `tests/plugin-context-session-file.test.ts`

**具体改动**

- `createPluginContext` 参数新增 `getSessionFile?: Function`。
- 返回 ctx 新增：

```ts
getSessionFile(fileId: string, options?: { sessionPath?: string })
```

- 返回值使用现有 `serializeSessionFile`，不要暴露 registry 私有对象。
- `core/engine.ts` 创建 plugin context 时传入：

```ts
getSessionFile: (fileId, options) => this.getSessionFile(fileId, options)
```

- 不暴露 `getSessionFileBySourceKey`，sources API 只需按上传返回的 `fileId` 解析。

**预估改动**

- 35-60 行

**风险**

- 中。涉及 plugin capability surface，但只读且 education-core 是 full-access hidden builtin。

**验证命令**

```bash
npx vitest run tests/plugin-context-session-file.test.ts
npm run typecheck
```

---

### L1-3 source registry 持久化与状态机

**目标文件**

- Create: `plugins/education-core/lib/sources/source-ids.ts`
- Create: `plugins/education-core/lib/sources/source-registry.ts`
- Modify: `plugins/education-core/lib/education-ids.ts`
- Test: `tests/education-sources-registry.test.ts`

**具体改动**

- 新增 `assertSafeSourceId`，格式建议：`src_[a-f0-9]{16,32}`。
- source 状态机：`pending -> parsing -> ready | error`。
- registry API：

```ts
createSourceRecord(ctx, request)
listSources(ctx, studentId)
readSource(ctx, studentId, sourceId)
writeSourceStatus(ctx, source, statusPatch)
writeSourceChunks(ctx, studentId, sourceId, chunks)
deleteSource(ctx, studentId, sourceId)
```

- 存储布局：

```text
{ctx.dataDir}/students/{studentId}/sources/{sourceId}/metadata.json
{ctx.dataDir}/students/{studentId}/sources/{sourceId}/chunks.json
```

- `metadata.json` 不返回 `realPath`；仅保留 `sessionFileId`、`sessionPath`、`displayName`、`mime`、`size`。
- 写入统一使用 `atomicWriteSync`。

**预估改动**

- 220-320 行

**风险**

- 中。新持久化面，需确保 path segment 校验和原子写。

**验证命令**

```bash
npx vitest run tests/education-sources-registry.test.ts
npm run typecheck
```

---

### L1-4 parser + chunker MVP

**目标文件**

- Create: `plugins/education-core/lib/sources/source-parser.ts`
- Create: `plugins/education-core/lib/sources/source-chunker.ts`
- Test: `tests/education-source-parser.test.ts`

**具体改动**

- 支持格式：
  - MVP 内：`.pdf`、`.md`、`.markdown`、`.txt`、`.html`、`.htm`
  - 留到后续：`.docx`、`.pptx`、`.xlsx`、音视频、网页抓取、OCR
- PDF 使用现有依赖 `unpdf`，限制默认 `maxPages=25`、`maxChars=200000`。
- md/txt 直接 UTF-8 读取。
- html 先做轻量文本化：移除 `script/style`，去标签，基础 entity decode。MVP 不引入新 HTML parser。
- chunk 规则：
  - 目标 1000 字符，overlap 160 字符。
  - Markdown/HTML 优先按标题切分。
  - PDF 保留 `pageNumber` anchor。
- 每个 chunk 生成：
  - `chunkId = chk_${sourceHash}_${ordinal}`
  - `startOffset/endOffset`
  - `pageNumber?`
  - `heading?`
  - `textHash`

**预估改动**

- 260-420 行

**风险**

- 中。PDF 解析可能慢或遇到扫描件；必须写入 `error` 状态而不是抛出 500。

**验证命令**

```bash
npx vitest run tests/education-source-parser.test.ts
npm run typecheck
```

---

### L1-5 sources routes

**目标文件**

- Create: `plugins/education-core/routes/sources.ts`
- Test: `tests/education-sources-route.test.ts`

**具体改动**

暴露 plugin 内部 routes：

- `POST /sources`
- `GET /sources`
- `DELETE /sources/:sourceId`
- `DELETE /sources?sourceId=...` 作为兼容入口
- `POST /sources/:sourceId/reindex`
- `POST /sources/search`

外部前端调用路径：

```text
/api/plugins/education-core/sources
/api/plugins/education-core/sources/search
/api/plugins/education-core/sources/{sourceId}/reindex
```

`POST /sources` 行为：

- `input.kind === "session_file"`：通过 `ctx.getSessionFile(fileId, { sessionPath })` 解析上传文件。
- `input.kind === "inline_text"`：用于粘贴文本、测试和未来网页抽取结果。
- 默认 `parseNow=true`，同步解析小文件；失败时返回 `ok:false` + 已落盘 `status:error` 的 source。
- 不接受 arbitrary `filePath`。

`POST /sources/search` 行为：

- 仅搜索 `status=ready` 的 source。
- 限制 `limit <= 12`、单次上下文输出 `maxContextChars <= 8000`。
- 返回 chunk 级 citation。

**预估改动**

- 220-340 行

**风险**

- 中。API 是前后端并行接口，必须先锁契约。

**验证命令**

```bash
npx vitest run tests/education-sources-route.test.ts
npm run test:education
```

---

### L1-6 扩展 course source refs 为 chunk citation

**目标文件**

- Modify: `plugins/education-core/lib/course-knowledge/types.ts`
- Modify: `plugins/education-core/lib/course-knowledge/source-refs.ts`
- Test: `tests/learnos-source-refs.test.ts`

**具体改动**

- `CourseSourceRef` 增加可选字段：

```ts
chunkId?: string;
anchor?: LearnOSCitationAnchor;
locator?: string;
```

- 保持现有字段不变：`sourceId/filePath/title/chapterId/kind/grounding/excerpt/confidence`。
- `selectCourseSourceRefs` 保持旧 course-workspace 行为；新增 helper：

```ts
toCourseSourceRefFromChunk(result: LearnOSSourceSearchResult): CourseSourceRef
```

- `locator` 示例：
  - PDF：`p.12`
  - Markdown/HTML：`# 概念介绍`
  - Text：`chars 1200-2199`

**预估改动**

- 60-110 行

**风险**

- 低。全是可选字段，旧测试应继续通过。

**验证命令**

```bash
npx vitest run tests/learnos-source-refs.test.ts
npm run test:education
```

---

### L1-7 `/learnos/turn` 接入 sourceIds

**目标文件**

- Modify: `plugins/education-core/routes/learnos.ts`
- Modify: `plugins/education-core/lib/learnos-control/dynamic-loop.ts`
- Modify: `plugins/education-core/lib/learnos-control/types.ts`
- Test: `tests/learnos-routes.test.ts`

**具体改动**

- `POST /learnos/turn` body 新增可选字段：
  - `sourceIds?: string[]`
  - `sourceQuery?: string`
  - `sourceRefs?: LearnOSSourceRef[]`
  - `sessionPath?: string`
- 当 `sourceIds` 存在：
  - 用 `message || topic || sourceQuery` 调 `/sources/search` 内部 helper。
  - 取最多 6 个 chunk，拼成 source context。
  - 若 `sessionPath` 可用且 `ctx.bus.request` 可用，调用已有 next-turn context 通道，把来源片段注入下一轮对话上下文。
- `runLearnOSTurn` 返回值新增可选：

```ts
sourceContext: {
  sourceIds: string[];
  refs: LearnOSSourceRef[];
  injected: boolean;
  skippedReason?: string;
} | null
```

- 不传 `sourceIds` 时结果结构除 `sourceContext:null` 外不变；如担心快照测试，可只在有来源时返回该字段。

**预估改动**

- 120-190 行

**风险**

- 中。需要避免把超长来源塞入 prompt；必须 clamp chunk 数和字符数。

**验证命令**

```bash
npx vitest run tests/learnos-routes.test.ts tests/education-sources-route.test.ts
npm run test:education
```

---

### L1-8 品牌清洗 L1

**目标文件与替换内容**

- `cli/entry.ts`：`Starting local HanaAgent Server...` → `Starting local LearnOS Server...`
- `cli/chat.ts`：`HanaAgent Server` → `LearnOS Server`
- `cli/server-runner.ts`：server readiness error 改为 `LearnOS Server`
- `cli/args.ts`：help 中 `hana serve` 保留兼容说明，主示例改 `learnos serve`
- `server/index.ts`：注释、启动日志、冲突提示改为 `LearnOS Server`
- `server/cli.ts`：fallback agent `Hanako` → `LearnOS Tutor`
- `server/routes/chat.ts`：默认标题 `HanaAgent` → `LearnOS`
- `server/routes/mobile-workbench.ts`：fallback `Hanako` → `LearnOS Tutor`
- `lib/debug-log.ts`：debug header `HanaAgent v...` → `LearnOS v...`
- `lib/llm/provider-client.ts`：`HanaAgent/1.0` → `LearnOS/1.0`
- `lib/tools/web-fetch.ts`、`lib/tools/install-skill.ts`、`lib/skills/skill-package-installer.ts`：`HanaAgentBot/1.0` → `LearnOSBot/1.0`
- `lib/tools/update-settings-tool.ts`：tool description 改 LearnOS
- `lib/approval-gateway.ts`：`Hana’s automatic...` → `LearnOS automatic...`
- `core/llm-client.ts`：utility model 自称改 LearnOS
- `core/vision-bridge.ts`：auxiliary vision model 自称改 LearnOS
- `core/agent.ts`：system prompt 中 HanaAgent/OpenHanako/Hana UI 改 LearnOS/LearnOS UI
- `package.json`：删除或参数化 OpenHanako publish/update 元数据；不要保留 `openhanako` 作为默认发布目标

**不改**

- `HANA_HOME`
- `HANA_TOKEN`
- `hana_session`
- `X-Hana-*`
- `hana-background-result`
- `hana-deferred-result`
- sandbox/helper 名称

**预估改动**

- 120-220 行

**风险**

- 低到中。主要是字符串和 prompt；`package.json` 发布配置风险稍高。

**验证命令**

```bash
rg -i "HanaAgent|OpenHanako|MyTeacher|Hana UI|HanaAgentBot" cli server lib core package.json
npm run typecheck
npx vitest run tests/learnos-product-identity.test.ts
```

---

### L1-9 legacy route 隐藏配置

**目标文件**

- Modify: `shared/product-profile.ts`
- Modify: `core/server-runtime-context.ts`
- Modify: `server/routes/server-identity.ts`
- Test: `tests/learnos-product-identity.test.ts`
- Test: `tests/server-identity-route.test.ts`

**具体改动**

- `ProductProfile` 增加：

```ts
hiddenLegacySurfaces: readonly string[];
showLegacySurfacesEnv?: string;
```

- `LEARNOS_PRODUCT_PROFILE.hiddenLegacySurfaces` 设置：

```ts
[
  "bridge",
  "channels",
  "dm",
  "character-cards",
  "experiments",
  "diary",
  "plugin-marketplace",
  "skills-marketplace"
]
```

- `toServerIdentityResponse` 返回：

```ts
product: {
  id: "learnos",
  hiddenLegacySurfaces: [...],
  showLegacySurfaces: process.env.LEARNOS_SHOW_LEGACY_SURFACES === "1"
}
```

- 不卸载、不禁用、不删除这些 routes。前端只根据 identity 隐藏导航入口。

**预估改动**

- 50-90 行

**风险**

- 低。只增加 response 字段。

**验证命令**

```bash
npx vitest run tests/learnos-product-identity.test.ts tests/server-identity-route.test.ts
npm run typecheck
```

---

## Layer 2：依赖 Layer 1

### L2-1 sources API 端到端教育矩阵接入

**依赖**

- L1-1 到 L1-7

**目标文件**

- Modify: `scripts/test-education-matrix.mjs`
- Modify: `tests/education-agent-loop.test.ts`
- Create: `tests/education-sources-e2e.test.ts`

**具体改动**

- 新增矩阵场景：创建 inline markdown source → search → `/learnos/turn` 带 `sourceIds` → 返回 source refs → resource review 通过 course/note grounding。
- 覆盖 error source 不参与 search。
- 覆盖 delete 后 search 不返回 chunk。
- 覆盖 reindex 后 `indexedAt` 更新、chunk IDs 可变化但 sourceId 不变。

**预估改动**

- 120-200 行

**风险**

- 中。会扩大 education 测试覆盖面，可能暴露现有 fixture 假设。

**验证命令**

```bash
npm run test:education
npx vitest run tests/education-sources-e2e.test.ts tests/education-agent-loop.test.ts
```

---

### L2-2 LearnOS alias 层

**目标文件**

- Modify: `shared/hana-runtime-paths.ts`
- Modify: `shared/hana-runtime-paths.cjs`
- Modify: `cli/local-server.ts`
- Modify: `cli/client.ts`
- Modify: `cli/entry.ts`
- Modify: `core/engine.ts`
- Test: `tests/cli-local-server.test.ts`
- Test: `tests/learnos-plugin-compatibility.test.ts`

**具体改动**

- `shared/hana-runtime-paths.*` 已有 LearnOS resolver，保持 `HANA_HOME` fallback。
- `cli/local-server.ts` 改为 LearnOS 优先：

```ts
LEARNOS_HOME -> HANA_HOME -> ~/.learnos
```

- `readLocalServerInfo` message 改 LearnOS，但仍可读取 legacy home。
- `cli/client.ts`：

```ts
export { HanaCliClient as LearnOSCliClient };
```

- `core/engine.ts`：

```ts
export { HanaEngine as LearnOSEngine };
```

- `cli/entry.ts` 主命令文案使用 LearnOS；`hana` bin 继续作为兼容入口。
- `learnosFetch` 属于前端文件 `desktop/src/react/hooks/use-hana-fetch.ts`，由 Claude 实施；后端只保证 API 路径和 auth 不变。

**预估改动**

- 70-130 行

**风险**

- 中。CLI 本地连接和 runtime home 解析容易影响开发体验。

**验证命令**

```bash
npx vitest run tests/cli-local-server.test.ts tests/learnos-plugin-compatibility.test.ts
npm run typecheck
```

---

### L2-3 品牌清洗回归与残留白名单

**依赖**

- L1-8、L2-2

**目标文件**

- Create: `tests/learnos-brand-residue.test.ts`

**具体改动**

- 增加白名单式测试：
  - 禁止 L1 用户可见文件出现 `HanaAgent/OpenHanako/HanaAgentBot`
  - 允许协议白名单出现 `HANA_HOME/HANA_TOKEN/hana_session/X-Hana-*`
- 白名单明确写在测试中，防止后续误删协议兼容字段。

**预估改动**

- 80-130 行

**风险**

- 低

**验证命令**

```bash
npx vitest run tests/learnos-brand-residue.test.ts
npm run typecheck
```

---

### L2-4 sources API 安全与性能边界

**依赖**

- L1-3 到 L1-7

**目标文件**

- Modify: `plugins/education-core/lib/sources/source-parser.ts`
- Modify: `plugins/education-core/lib/sources/source-registry.ts`
- Modify: `plugins/education-core/routes/sources.ts`
- Test: `tests/education-sources-security.test.ts`

**具体改动**

- 限制：
  - inline text max 200k chars
  - PDF max 25 pages by default
  - source title max 160 chars
  - tags max 20，单 tag max 40 chars
  - search query max 500 chars
  - response source context max 8000 chars
- API 不返回 `realPath`。
- session-file 解析必须校验 `sessionPath` 与 request context/body 一致；没有 sessionPath 时允许解析但只在本地 loopback 下使用。
- parser error 落盘到 `metadata.error`，route 返回 422 而不是 500。

**预估改动**

- 80-150 行

**风险**

- 中。限制过严可能影响大 PDF，先按 MVP 保护本地体验。

**验证命令**

```bash
npx vitest run tests/education-sources-security.test.ts
npm run test:education
```

---

## API 契约 TypeScript

```ts
// shared/learnos-sources.ts

export type LearnOSStudentId = string;
export type LearnOSSourceId = string;
export type LearnOSSourceChunkId = string;

export type LearnOSSourceStatus =
  | "pending"
  | "parsing"
  | "ready"
  | "error";

export type LearnOSSourceKind =
  | "pdf"
  | "markdown"
  | "text"
  | "html"
  | "unknown";

export type LearnOSSourceInput =
  | {
      kind: "session_file";
      sessionFileId: string;
      sessionPath?: string;
    }
  | {
      kind: "inline_text";
      content: string;
      filename?: string;
      mediaType?: "text/plain" | "text/markdown" | "text/html";
    };

export interface LearnOSSourceFileRef {
  sessionFileId?: string;
  sessionPath?: string;
  displayName?: string;
  filename?: string;
  mime?: string;
  ext?: string;
  size?: number | null;
  sourceKey?: string;
}

export interface LearnOSSourceError {
  code:
    | "unsupported_format"
    | "file_not_found"
    | "parse_failed"
    | "empty_content"
    | "limit_exceeded"
    | "invalid_source";
  message: string;
  at: string;
}

export interface LearnOSSourceStats {
  charCount: number;
  chunkCount: number;
  pageCount?: number;
  truncated?: boolean;
}

export interface LearnOSSourceMetadata {
  schemaVersion: 1;
  sourceId: LearnOSSourceId;
  studentId: LearnOSStudentId;
  title: string;
  kind: LearnOSSourceKind;
  status: LearnOSSourceStatus;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  parseStartedAt?: string;
  indexedAt?: string;
  file?: LearnOSSourceFileRef;
  stats?: LearnOSSourceStats;
  error?: LearnOSSourceError;
}

export interface LearnOSCitationAnchor {
  sourceId: LearnOSSourceId;
  chunkId: LearnOSSourceChunkId;
  startOffset: number;
  endOffset: number;
  pageNumber?: number;
  heading?: string;
  textHash: string;
}

export interface LearnOSSourceChunk {
  schemaVersion: 1;
  chunkId: LearnOSSourceChunkId;
  sourceId: LearnOSSourceId;
  studentId: LearnOSStudentId;
  ordinal: number;
  text: string;
  excerpt: string;
  tokensEstimate: number;
  anchor: LearnOSCitationAnchor;
  createdAt: string;
}

export interface LearnOSSourceRef {
  sourceId: LearnOSSourceId;
  chunkId: LearnOSSourceChunkId;
  title: string;
  kind: LearnOSSourceKind;
  excerpt: string;
  confidence: number;
  locator?: string;
  anchor: LearnOSCitationAnchor;
}

export interface CreateLearnOSSourceRequest {
  studentId?: LearnOSStudentId;
  title?: string;
  tags?: string[];
  input: LearnOSSourceInput;
  parseNow?: boolean;
}

export interface CreateLearnOSSourceResponse {
  ok: true;
  studentId: LearnOSStudentId;
  source: LearnOSSourceMetadata;
  chunks?: LearnOSSourceChunk[];
}

export interface ListLearnOSSourcesResponse {
  ok: true;
  studentId: LearnOSStudentId;
  items: LearnOSSourceMetadata[];
}

export interface DeleteLearnOSSourceResponse {
  ok: true;
  studentId: LearnOSStudentId;
  sourceId: LearnOSSourceId;
  deleted: boolean;
}

export interface ReindexLearnOSSourceRequest {
  studentId?: LearnOSStudentId;
}

export interface ReindexLearnOSSourceResponse {
  ok: true;
  studentId: LearnOSStudentId;
  source: LearnOSSourceMetadata;
  chunks: LearnOSSourceChunk[];
}

export interface SearchLearnOSSourcesRequest {
  studentId?: LearnOSStudentId;
  query: string;
  sourceIds?: LearnOSSourceId[];
  limit?: number;
  minScore?: number;
}

export interface LearnOSSourceSearchResult {
  source: LearnOSSourceMetadata;
  chunk: LearnOSSourceChunk;
  score: number;
  ref: LearnOSSourceRef;
}

export interface SearchLearnOSSourcesResponse {
  ok: true;
  studentId: LearnOSStudentId;
  query: string;
  results: LearnOSSourceSearchResult[];
}

export interface LearnOSTurnSourceContext {
  sourceIds: LearnOSSourceId[];
  refs: LearnOSSourceRef[];
  injected: boolean;
  skippedReason?: "no_session_path" | "bus_unavailable" | "no_ready_sources" | "empty_results";
}

export interface LearnOSTurnWithSourcesRequest {
  studentId?: LearnOSStudentId;
  message?: string;
  learningSignal?: string;
  topic?: string;
  resourceGateMode?: "off" | "manual" | "strict_review" | "test_mode";
  repeatedConfusionCount?: number;
  recentOfferCount?: number;
  evidenceCount?: number;
  userConfirmedProfile?: boolean;
  explicitResourceRequest?: boolean;
  practiceFailed?: boolean;
  pathRequiresResource?: boolean;

  sessionPath?: string;
  sourceIds?: LearnOSSourceId[];
  sourceQuery?: string;
  sourceRefs?: LearnOSSourceRef[];
}
```

---
SESSION_ID: 019f2884-24aa-7f91-9ccc-e1b57219708b
