# LearnOS P1 Course Knowledge Space Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build LearnOS P1 as a course knowledge space that grounds personalized learning resources in visible course materials, notes, chapters, and source citations.

**Architecture:** Keep P1 as an education-domain layer inside `plugins/education-core`, using pure TypeScript contracts for course manifests, workspace indexing, and source references. Connect that layer to the existing P0 LearnOS control loop through review rules and route payloads, while keeping full RAG, knowledge graphs, course-builder backends, and video generation out of scope.

**Tech Stack:** TypeScript, Hono plugin routes, Vitest, jsdom, existing `education-core` plugin routes/assets, local filesystem reads through safe route adapters, plain JS/CSS for the plugin page.

---

## Reality Check

P1 is feasible, but only if it stays narrow.

The right P1 is not a full course platform. It is a course-grounding layer for the P0 personalized learning loop:

- A course workspace can be indexed.
- `jian.md` remains the backend/internal note file name.
- The frontend always calls those files "笔记".
- Generated learning resources can carry course source references.
- Review rules can reject or downgrade resources that lack course grounding.
- The competition demo can show one complete course document set as system input.

Do not add these to P1:

- Full RAG/vector database.
- Full knowledge graph.
- Teacher CMS/course-builder backend.
- Video or animation generation.
- Classroom, homework, gradebook, or multi-student teacher dashboards.
- New LangGraph, Temporal, or other workflow runtimes.
- Global package rename or installer/updater migration.

External engineering references support this scope:

- Anthropic's agent guidance favors simple composable workflows before complex autonomy: https://www.anthropic.com/engineering/building-effective-agents
- OpenAI Agents SDK documents code-driven orchestration and LLM-driven orchestration as separate multi-agent patterns: https://openai.github.io/openai-agents-python/multi_agent/
- LangGraph's durable workflow model is useful as a future direction, but too heavy for P1 unless the project already needs long-running graph execution: https://docs.langchain.com/oss/python/langgraph/overview

## P0 Closure Gate Before P1 Execution

P0 has passing focused LearnOS tests and the education matrix, but P1 execution should start only after these final gates pass:

- `npx.cmd vitest run tests/learnos-control-policy.test.ts tests/learnos-control-loop.test.ts tests/learnos-routes.test.ts tests/learnos-page-dom.test.ts`
- `npm.cmd run test:education`
- `npm.cmd run typecheck`
- `npm.cmd run build:renderer`

Browser QA before P1:

- First viewport says LearnOS.
- Chinese renders correctly in the browser.
- No HanaAgent/Hanako/GitHub/author/version appears outside About/Credits.
- About/Credits includes Apache 2.0 and upstream acknowledgement.
- Course workspace UI says "笔记", not `jian.md`.
- Resource offer choices do not crowd the conversation UI.

## File Structure

Create:

- `plugins/education-core/lib/course-knowledge/types.ts`  
  Shared P1 course contracts: manifest, chapter, file index item, source reference, source grounding type.

- `plugins/education-core/lib/course-knowledge/course-manifest.ts`  
  Manifest normalization and default course manifest construction.

- `plugins/education-core/lib/course-knowledge/course-indexer.ts`  
  Pure course workspace indexer over file path/content inputs. Classifies files, chapters, notes, topics, and coverage.

- `plugins/education-core/lib/course-knowledge/source-refs.ts`  
  Selects source references for a topic/resource and marks fallbacks as general supplement instead of pretending they are course-grounded.

- `plugins/education-core/routes/course-workspace.ts`  
  Hono route for indexing either a provided virtual file list or a real local course root. Keeps filesystem access isolated from pure indexing logic.

- `docs/learnos/demo-course/ai-intro/course-manifest.json`  
  Demo course manifest for competition inspection.

- `docs/learnos/demo-course/ai-intro/chapters/01-foundations/jian.md`  
  Backend note file. Frontend must show it as "笔记".

- `docs/learnos/demo-course/ai-intro/chapters/01-foundations/lecture.md`  
  Demo lecture material.

- `docs/learnos/demo-course/ai-intro/chapters/01-foundations/exercises.md`  
  Demo exercises.

- `docs/learnos/demo-course/ai-intro/chapters/01-foundations/cases.md`  
  Demo applied case material.

- `docs/learnos/demo-course/ai-intro/chapters/02-representation/jian.md`
- `docs/learnos/demo-course/ai-intro/chapters/02-representation/lecture.md`
- `docs/learnos/demo-course/ai-intro/chapters/02-representation/exercises.md`
- `docs/learnos/demo-course/ai-intro/chapters/02-representation/readings.md`

- `tests/learnos-course-manifest.test.ts`
- `tests/learnos-course-indexer.test.ts`
- `tests/learnos-source-refs.test.ts`
- `tests/learnos-course-workspace-routes.test.ts`
- `tests/learnos-course-page-dom.test.ts`

Modify:

- `plugins/education-core/lib/learnos-control/types.ts`  
  Add course source reference types to P0/P1 control payloads.

- `plugins/education-core/lib/learnos-control/review-rules.ts`  
  Accept `sourceRefs` while preserving P0 `hasCourseSource` compatibility.

- `plugins/education-core/routes/learnos.ts`  
  Accept `sourceRefs` in `/learnos/review` and `/learnos/resource-choice`; attach accepted refs to generated lightweight resources.

- `plugins/education-core/routes/page.ts`  
  Add stable DOM containers for course knowledge space if missing.

- `plugins/education-core/assets/education-page.js`  
  Render course knowledge index, source references, and user-facing "笔记" wording.

- `plugins/education-core/assets/education-page.css`  
  Style course knowledge space as a compact workspace band/sidebar, not a large admin panel.

- Route registration file for education plugin routes  
  Register `course-workspace.ts` beside the existing `learnos.ts`, `profile.ts`, `paths.ts`, `assessments.ts`, and resource routes. Inspect the current plugin route registration point before editing.

## Task 0: P0 Closure Gate

**Files:**
- No source files changed.
- Possible test-only fixes if typecheck/build/browser QA exposes a real P0 defect.

- [ ] **Step 1: Run focused LearnOS tests**

Run:

```powershell
npx.cmd vitest run tests/learnos-control-policy.test.ts tests/learnos-control-loop.test.ts tests/learnos-routes.test.ts tests/learnos-page-dom.test.ts
```

Expected: PASS.

- [ ] **Step 2: Run education matrix**

Run:

```powershell
npm.cmd run test:education
```

Expected: PASS.

- [ ] **Step 3: Run typecheck**

Run:

```powershell
npm.cmd run typecheck
```

Expected: PASS.

- [ ] **Step 4: Build renderer**

Run:

```powershell
npm.cmd run build:renderer
```

Expected: PASS.

- [ ] **Step 5: Browser QA**

Start the renderer:

```powershell
npm.cmd run dev:renderer -- --host 127.0.0.1
```

Open the LearnOS education plugin page in the in-app browser and verify:

- First viewport says LearnOS.
- Chinese text is readable.
- Main UI does not show HanaAgent, Hanako, upstream GitHub, original author, or original version.
- About/Credits contains Apache 2.0 and upstream acknowledgement.
- Course workspace says "笔记" and never exposes `jian.md`.

- [ ] **Step 6: Commit P0 closure fixes only if fixes were needed**

```powershell
git add plugins/education-core tests
git commit -m "test(learnos): close P0 verification gate"
```

## Task 1: Course Manifest Contracts

**Files:**
- Create: `plugins/education-core/lib/course-knowledge/types.ts`
- Create: `plugins/education-core/lib/course-knowledge/course-manifest.ts`
- Test: `tests/learnos-course-manifest.test.ts`

- [ ] **Step 1: Write failing manifest tests**

Create `tests/learnos-course-manifest.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createDefaultCourseManifest, normalizeCourseManifest } from "../plugins/education-core/lib/course-knowledge/course-manifest.ts";

describe("LearnOS course manifest", () => {
  it("normalizes a competition course manifest", () => {
    const manifest = normalizeCourseManifest({
      courseId: "ai-intro",
      title: "人工智能导论",
      discipline: "计算机与人工智能",
      level: "undergraduate",
      description: "面向本科低年级的人工智能基础课程。",
      chapters: [
        {
          id: "01-foundations",
          title: "人工智能基础",
          objectives: ["理解智能体、搜索、表示学习的基础关系"],
          prerequisites: ["离散数学基础"],
        },
      ],
    });

    expect(manifest.courseId).toBe("ai-intro");
    expect(manifest.title).toBe("人工智能导论");
    expect(manifest.chapters[0]).toMatchObject({
      id: "01-foundations",
      title: "人工智能基础",
    });
    expect(manifest.sourcePolicy.requireCourseSourceForPush).toBe(true);
  });

  it("creates a conservative default manifest when metadata is missing", () => {
    const manifest = createDefaultCourseManifest("机器学习基础");

    expect(manifest).toMatchObject({
      courseId: "machine-learning-foundations",
      title: "机器学习基础",
      discipline: "通用课程",
      level: "undergraduate",
    });
    expect(manifest.chapters).toEqual([]);
    expect(manifest.sourcePolicy.allowGeneralSupplement).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npx.cmd vitest run tests/learnos-course-manifest.test.ts
```

Expected: FAIL because `course-knowledge/course-manifest.ts` does not exist.

- [ ] **Step 3: Add course types**

Create `plugins/education-core/lib/course-knowledge/types.ts`:

```ts
export type CourseLevel = "undergraduate" | "graduate" | "vocational" | "general";

export type CourseSourceKind =
  | "syllabus"
  | "lecture"
  | "exercise"
  | "case"
  | "reading"
  | "note"
  | "reference"
  | "unknown";

export type SourceGrounding = "course" | "note" | "general_supplement";

export interface CourseChapter {
  id: string;
  title: string;
  objectives: string[];
  prerequisites: string[];
}

export interface CourseSourcePolicy {
  requireCourseSourceForPush: boolean;
  allowGeneralSupplement: boolean;
  maxSourceRefsPerResource: number;
}

export interface CourseManifest {
  courseId: string;
  title: string;
  discipline: string;
  level: CourseLevel;
  description: string;
  chapters: CourseChapter[];
  sourcePolicy: CourseSourcePolicy;
}

export interface CourseWorkspaceFile {
  path: string;
  content?: string;
  size?: number;
}

export interface CourseIndexedFile {
  id: string;
  path: string;
  title: string;
  kind: CourseSourceKind;
  chapterId: string | null;
  topics: string[];
  noteSummary: string | null;
  excerpt: string;
}

export interface CourseChapterIndex {
  chapter: CourseChapter;
  files: CourseIndexedFile[];
  noteSummary: string | null;
  topics: string[];
}

export interface CourseWorkspaceIndex {
  course: CourseManifest;
  files: CourseIndexedFile[];
  chapters: CourseChapterIndex[];
  coverage: {
    fileCount: number;
    noteCount: number;
    chapterCount: number;
    groundedFileCount: number;
  };
}

export interface CourseSourceRef {
  sourceId: string;
  filePath: string;
  title: string;
  chapterId: string | null;
  kind: CourseSourceKind;
  grounding: SourceGrounding;
  excerpt: string;
  confidence: number;
}
```

- [ ] **Step 4: Implement manifest normalization**

Create `plugins/education-core/lib/course-knowledge/course-manifest.ts`:

```ts
import type { CourseChapter, CourseLevel, CourseManifest, CourseSourcePolicy } from "./types.ts";

const DEFAULT_SOURCE_POLICY: CourseSourcePolicy = {
  requireCourseSourceForPush: true,
  allowGeneralSupplement: true,
  maxSourceRefsPerResource: 3,
};

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function slugify(value: string) {
  const ascii = value
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-");
  return ascii || "course";
}

function normalizeLevel(value: unknown): CourseLevel {
  const text = compact(value, "undergraduate");
  if (text === "undergraduate" || text === "graduate" || text === "vocational" || text === "general") return text;
  return "undergraduate";
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => compact(item)).filter(Boolean);
}

function normalizeChapter(value: unknown, index: number): CourseChapter {
  const record = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const title = compact(record.title, `第 ${index + 1} 章`);
  return {
    id: compact(record.id, slugify(title)),
    title,
    objectives: normalizeStringArray(record.objectives),
    prerequisites: normalizeStringArray(record.prerequisites),
  };
}

export function normalizeCourseManifest(value: unknown): CourseManifest {
  const record = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const title = compact(record.title, "未命名课程");
  const chapters = Array.isArray(record.chapters)
    ? record.chapters.map((chapter, index) => normalizeChapter(chapter, index))
    : [];
  const sourcePolicy = record.sourcePolicy && typeof record.sourcePolicy === "object" && !Array.isArray(record.sourcePolicy)
    ? record.sourcePolicy as Record<string, unknown>
    : {};

  return {
    courseId: compact(record.courseId, slugify(title)),
    title,
    discipline: compact(record.discipline, "通用课程"),
    level: normalizeLevel(record.level),
    description: compact(record.description, ""),
    chapters,
    sourcePolicy: {
      requireCourseSourceForPush: sourcePolicy.requireCourseSourceForPush !== false,
      allowGeneralSupplement: sourcePolicy.allowGeneralSupplement !== false,
      maxSourceRefsPerResource: Math.max(1, Math.min(5, Number(sourcePolicy.maxSourceRefsPerResource ?? DEFAULT_SOURCE_POLICY.maxSourceRefsPerResource) || 3)),
    },
  };
}

export function createDefaultCourseManifest(title: string): CourseManifest {
  return normalizeCourseManifest({
    courseId: slugify(title),
    title,
    discipline: "通用课程",
    level: "undergraduate",
    description: "",
    chapters: [],
    sourcePolicy: DEFAULT_SOURCE_POLICY,
  });
}
```

- [ ] **Step 5: Run manifest tests**

Run:

```powershell
npx.cmd vitest run tests/learnos-course-manifest.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add plugins/education-core/lib/course-knowledge/types.ts plugins/education-core/lib/course-knowledge/course-manifest.ts tests/learnos-course-manifest.test.ts
git commit -m "feat(learnos): add course manifest contract"
```

## Task 2: Course Workspace Indexer

**Files:**
- Create: `plugins/education-core/lib/course-knowledge/course-indexer.ts`
- Test: `tests/learnos-course-indexer.test.ts`

- [ ] **Step 1: Write failing indexer tests**

Create `tests/learnos-course-indexer.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { normalizeCourseManifest } from "../plugins/education-core/lib/course-knowledge/course-manifest.ts";
import { indexCourseWorkspace } from "../plugins/education-core/lib/course-knowledge/course-indexer.ts";

describe("LearnOS course workspace indexer", () => {
  const manifest = normalizeCourseManifest({
    courseId: "ai-intro",
    title: "人工智能导论",
    discipline: "计算机与人工智能",
    chapters: [
      { id: "01-foundations", title: "人工智能基础", objectives: ["解释智能体和学习任务"], prerequisites: [] },
      { id: "02-representation", title: "知识表示与特征", objectives: ["理解表示对模型效果的影响"], prerequisites: ["人工智能基础"] },
    ],
  });

  it("indexes course files, chapters, topics, and internal jian notes", () => {
    const index = indexCourseWorkspace({
      manifest,
      files: [
        { path: "chapters/01-foundations/jian.md", content: "# 第一章笔记\n学生容易混淆智能体、环境和任务边界。" },
        { path: "chapters/01-foundations/lecture.md", content: "# 智能体基础\n## 智能体\n## 搜索" },
        { path: "chapters/01-foundations/exercises.md", content: "# 练习\n1. 区分智能体和程序。" },
        { path: "chapters/02-representation/readings.md", content: "# 拓展阅读\n表示学习与特征工程。" },
      ],
    });

    expect(index.coverage).toMatchObject({
      fileCount: 4,
      noteCount: 1,
      chapterCount: 2,
      groundedFileCount: 4,
    });
    expect(index.files.find((file) => file.path.endsWith("jian.md"))).toMatchObject({
      kind: "note",
      title: "第一章笔记",
      noteSummary: "第一章笔记 学生容易混淆智能体、环境和任务边界。",
    });
    expect(index.chapters[0].topics).toContain("智能体基础");
    expect(index.chapters[1].files[0].kind).toBe("reading");
  });

  it("filters hidden and heavyweight workspace files", () => {
    const index = indexCourseWorkspace({
      manifest,
      files: [
        { path: ".git/config", content: "ignored" },
        { path: "node_modules/pkg/index.js", content: "ignored" },
        { path: "chapters/01-foundations/lecture.md", content: "# 可用讲义" },
      ],
    });

    expect(index.files.map((file) => file.path)).toEqual(["chapters/01-foundations/lecture.md"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npx.cmd vitest run tests/learnos-course-indexer.test.ts
```

Expected: FAIL because `course-indexer.ts` does not exist.

- [ ] **Step 3: Implement indexer**

Create `plugins/education-core/lib/course-knowledge/course-indexer.ts`:

```ts
import type {
  CourseIndexedFile,
  CourseManifest,
  CourseSourceKind,
  CourseWorkspaceFile,
  CourseWorkspaceIndex,
} from "./types.ts";

interface IndexInput {
  manifest: CourseManifest;
  files: CourseWorkspaceFile[];
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function normalizePath(filePath: string) {
  return filePath.replace(/\\/g, "/").replace(/^\/+/, "");
}

function isIgnoredPath(filePath: string) {
  const normalized = normalizePath(filePath);
  return /(^|\/)(\.git|node_modules|dist|dist-server|dist-renderer|\.cache)(\/|$)/.test(normalized);
}

function classifyFile(filePath: string): CourseSourceKind {
  const lower = normalizePath(filePath).toLowerCase();
  if (/(^|\/)jian\.md$/.test(lower)) return "note";
  if (/syllabus|outline|大纲/.test(lower)) return "syllabus";
  if (/exercise|practice|quiz|练习|习题/.test(lower)) return "exercise";
  if (/case|lab|project|案例|实验|实操/.test(lower)) return "case";
  if (/reading|paper|reference|阅读|论文|参考/.test(lower)) return "reading";
  if (/lecture|lesson|chapter|讲义|课程/.test(lower)) return "lecture";
  if (/\.md$|\.txt$/.test(lower)) return "reference";
  return "unknown";
}

function titleFromContentOrPath(content: string, filePath: string) {
  const heading = content.split(/\r?\n/).map((line) => line.trim()).find((line) => /^#{1,3}\s+/.test(line));
  if (heading) return heading.replace(/^#{1,3}\s+/, "").trim();
  const base = normalizePath(filePath).split("/").pop() || filePath;
  return base.replace(/\.[^.]+$/, "");
}

function extractTopics(content: string, title: string) {
  const headings = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^#{1,3}\s+/.test(line))
    .map((line) => line.replace(/^#{1,3}\s+/, "").trim())
    .filter(Boolean);
  return Array.from(new Set([title, ...headings])).slice(0, 8);
}

function excerpt(content: string) {
  return compact(content.replace(/^#{1,6}\s+/gm, ""), "").slice(0, 180);
}

function noteSummary(kind: CourseSourceKind, title: string, content: string) {
  if (kind !== "note") return null;
  return compact(`${title} ${content.replace(/^#{1,6}\s+/gm, "")}`).slice(0, 140);
}

function chapterIdForPath(manifest: CourseManifest, filePath: string) {
  const normalized = normalizePath(filePath).toLowerCase();
  const found = manifest.chapters.find((chapter) => {
    const id = chapter.id.toLowerCase();
    const title = chapter.title.toLowerCase();
    return normalized.includes(id) || normalized.includes(title);
  });
  return found?.id ?? null;
}

function fileId(filePath: string) {
  return normalizePath(filePath).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, "-").replace(/^-+|-+$/g, "");
}

export function indexCourseWorkspace(input: IndexInput): CourseWorkspaceIndex {
  const files: CourseIndexedFile[] = input.files
    .map((file) => ({ ...file, path: normalizePath(file.path) }))
    .filter((file) => file.path && !isIgnoredPath(file.path))
    .map((file) => {
      const content = String(file.content ?? "");
      const kind = classifyFile(file.path);
      const title = titleFromContentOrPath(content, file.path);
      return {
        id: fileId(file.path),
        path: file.path,
        title,
        kind,
        chapterId: chapterIdForPath(input.manifest, file.path),
        topics: extractTopics(content, title),
        noteSummary: noteSummary(kind, title, content),
        excerpt: excerpt(content),
      };
    });

  const chapters = input.manifest.chapters.map((chapter) => {
    const chapterFiles = files.filter((file) => file.chapterId === chapter.id);
    const note = chapterFiles.find((file) => file.kind === "note" && file.noteSummary);
    return {
      chapter,
      files: chapterFiles,
      noteSummary: note?.noteSummary ?? null,
      topics: Array.from(new Set(chapterFiles.flatMap((file) => file.topics))).slice(0, 12),
    };
  });

  return {
    course: input.manifest,
    files,
    chapters,
    coverage: {
      fileCount: files.length,
      noteCount: files.filter((file) => file.kind === "note").length,
      chapterCount: input.manifest.chapters.length,
      groundedFileCount: files.filter((file) => file.chapterId || file.kind === "syllabus").length,
    },
  };
}
```

- [ ] **Step 4: Run indexer tests**

Run:

```powershell
npx.cmd vitest run tests/learnos-course-indexer.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add plugins/education-core/lib/course-knowledge/course-indexer.ts tests/learnos-course-indexer.test.ts
git commit -m "feat(learnos): index course workspace files"
```

## Task 3: Course Source References

**Files:**
- Create: `plugins/education-core/lib/course-knowledge/source-refs.ts`
- Test: `tests/learnos-source-refs.test.ts`

- [ ] **Step 1: Write failing source reference tests**

Create `tests/learnos-source-refs.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { normalizeCourseManifest } from "../plugins/education-core/lib/course-knowledge/course-manifest.ts";
import { indexCourseWorkspace } from "../plugins/education-core/lib/course-knowledge/course-indexer.ts";
import { selectCourseSourceRefs } from "../plugins/education-core/lib/course-knowledge/source-refs.ts";

describe("LearnOS course source references", () => {
  const index = indexCourseWorkspace({
    manifest: normalizeCourseManifest({
      courseId: "ai-intro",
      title: "人工智能导论",
      chapters: [{ id: "01-foundations", title: "人工智能基础", objectives: [], prerequisites: [] }],
    }),
    files: [
      { path: "chapters/01-foundations/jian.md", content: "# 智能体笔记\n学生常把智能体等同于模型。" },
      { path: "chapters/01-foundations/lecture.md", content: "# 智能体基础\n智能体需要感知环境并采取行动。" },
      { path: "chapters/01-foundations/exercises.md", content: "# 智能体练习\n解释智能体、环境、动作。" },
    ],
  });

  it("selects grounded course and note references for a topic", () => {
    const refs = selectCourseSourceRefs(index, "智能体", 3);

    expect(refs).toHaveLength(3);
    expect(refs[0]).toMatchObject({
      grounding: "note",
      kind: "note",
      chapterId: "01-foundations",
    });
    expect(refs.some((ref) => ref.kind === "lecture")).toBe(true);
    expect(refs.every((ref) => ref.filePath !== "通用补充")).toBe(true);
  });

  it("marks fallback material as general supplement instead of fake course evidence", () => {
    const refs = selectCourseSourceRefs({ ...index, files: [], chapters: [] }, "Transformer QKV", 3);

    expect(refs).toEqual([
      {
        sourceId: "general-supplement",
        filePath: "通用补充",
        title: "通用补充",
        chapterId: null,
        kind: "reference",
        grounding: "general_supplement",
        excerpt: "课程资料中暂未找到直接来源，资源只能作为通用补充草稿。",
        confidence: 0.2,
      },
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npx.cmd vitest run tests/learnos-source-refs.test.ts
```

Expected: FAIL because `source-refs.ts` does not exist.

- [ ] **Step 3: Implement source reference selection**

Create `plugins/education-core/lib/course-knowledge/source-refs.ts`:

```ts
import type { CourseIndexedFile, CourseSourceRef, CourseWorkspaceIndex } from "./types.ts";

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function scoreFile(file: CourseIndexedFile, topic: string) {
  const needle = topic.toLowerCase();
  const haystack = [file.title, file.path, file.excerpt, ...file.topics].join(" ").toLowerCase();
  let score = haystack.includes(needle) ? 0.55 : 0.15;
  if (file.kind === "note") score += 0.25;
  if (file.kind === "lecture") score += 0.15;
  if (file.kind === "exercise" || file.kind === "case") score += 0.1;
  if (file.chapterId) score += 0.05;
  return Math.min(0.95, score);
}

function toSourceRef(file: CourseIndexedFile, topic: string): CourseSourceRef {
  const confidence = scoreFile(file, topic);
  return {
    sourceId: file.id,
    filePath: file.path,
    title: file.title,
    chapterId: file.chapterId,
    kind: file.kind,
    grounding: file.kind === "note" ? "note" : "course",
    excerpt: compact(file.excerpt, file.title).slice(0, 180),
    confidence,
  };
}

export function generalSupplementSourceRef(): CourseSourceRef {
  return {
    sourceId: "general-supplement",
    filePath: "通用补充",
    title: "通用补充",
    chapterId: null,
    kind: "reference",
    grounding: "general_supplement",
    excerpt: "课程资料中暂未找到直接来源，资源只能作为通用补充草稿。",
    confidence: 0.2,
  };
}

export function selectCourseSourceRefs(index: CourseWorkspaceIndex, topic: string, limit = 3): CourseSourceRef[] {
  const safeLimit = Math.max(1, Math.min(5, Math.floor(limit || 3)));
  const refs = index.files
    .filter((file) => file.kind !== "unknown")
    .map((file) => toSourceRef(file, topic))
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, safeLimit);
  return refs.length > 0 ? refs : [generalSupplementSourceRef()];
}

export function hasGroundedCourseSource(refs: CourseSourceRef[]) {
  return refs.some((ref) => (ref.grounding === "course" || ref.grounding === "note") && ref.confidence >= 0.35);
}
```

- [ ] **Step 4: Run source reference tests**

Run:

```powershell
npx.cmd vitest run tests/learnos-source-refs.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add plugins/education-core/lib/course-knowledge/source-refs.ts tests/learnos-source-refs.test.ts
git commit -m "feat(learnos): select grounded course source refs"
```

## Task 4: Course Workspace Routes

**Files:**
- Create: `plugins/education-core/routes/course-workspace.ts`
- Test: `tests/learnos-course-workspace-routes.test.ts`
- Modify: education plugin route registration file after inspection

- [ ] **Step 1: Write failing route tests**

Create `tests/learnos-course-workspace-routes.test.ts`:

```ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import registerCourseWorkspaceRoutes from "../plugins/education-core/routes/course-workspace.ts";

describe("LearnOS course workspace routes", () => {
  const roots: string[] = [];

  afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  });

  it("indexes a virtual course file list", async () => {
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/course-workspace/index", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        manifest: {
          courseId: "ai-intro",
          title: "人工智能导论",
          chapters: [{ id: "01-foundations", title: "人工智能基础", objectives: [], prerequisites: [] }],
        },
        files: [
          { path: "chapters/01-foundations/jian.md", content: "# 笔记\n智能体不是单个模型。" },
          { path: "chapters/01-foundations/lecture.md", content: "# 智能体基础\n智能体感知环境并行动。" },
        ],
      }),
    });

    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(data.index.coverage).toMatchObject({ fileCount: 2, noteCount: 1 });
    expect(JSON.stringify(data)).not.toContain("HanaAgent");
  });

  it("reads a local course root and hides backend jian wording in display labels", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "learnos-course-"));
    roots.push(root);
    fs.mkdirSync(path.join(root, "chapters", "01-foundations"), { recursive: true });
    fs.writeFileSync(path.join(root, "course-manifest.json"), JSON.stringify({
      courseId: "ai-intro",
      title: "人工智能导论",
      chapters: [{ id: "01-foundations", title: "人工智能基础", objectives: [], prerequisites: [] }],
    }), "utf-8");
    fs.writeFileSync(path.join(root, "chapters", "01-foundations", "jian.md"), "# 章节笔记\n学生容易混淆智能体和模型。", "utf-8");

    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/course-workspace/index", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rootPath: root }),
    });

    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.index.coverage.noteCount).toBe(1);
    expect(data.displayLabels.note).toBe("笔记");
    expect(data.displayLabels.internalNoteFile).toBeUndefined();
  });

  it("returns source refs for a topic", async () => {
    const app = new Hono();
    registerCourseWorkspaceRoutes(app, { pluginId: "education-core" });

    const res = await app.request("http://plugin/course-workspace/source-refs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        topic: "智能体",
        manifest: {
          title: "人工智能导论",
          chapters: [{ id: "01-foundations", title: "人工智能基础", objectives: [], prerequisites: [] }],
        },
        files: [
          { path: "chapters/01-foundations/lecture.md", content: "# 智能体基础\n智能体感知环境并行动。" },
        ],
      }),
    });

    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(data.sourceRefs[0]).toMatchObject({
      grounding: "course",
      chapterId: "01-foundations",
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npx.cmd vitest run tests/learnos-course-workspace-routes.test.ts
```

Expected: FAIL because `routes/course-workspace.ts` does not exist.

- [ ] **Step 3: Implement route**

Create `plugins/education-core/routes/course-workspace.ts`:

```ts
import fs from "node:fs";
import path from "node:path";
import { normalizeCourseManifest } from "../lib/course-knowledge/course-manifest.ts";
import { indexCourseWorkspace } from "../lib/course-knowledge/course-indexer.ts";
import { selectCourseSourceRefs } from "../lib/course-knowledge/source-refs.ts";
import type { CourseWorkspaceFile } from "../lib/course-knowledge/types.ts";

const MAX_FILES = 256;
const MAX_FILE_BYTES = 512 * 1024;
const READABLE_EXTENSIONS = new Set([".md", ".txt", ".json"]);

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

async function readBody(c: any) {
  try {
    return asRecord(await c.req.json());
  } catch {
    return {};
  }
}

function normalizeVirtualFiles(value: unknown): CourseWorkspaceFile[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const record = asRecord(item);
    return {
      path: compact(record.path),
      content: typeof record.content === "string" ? record.content : "",
      size: Number(record.size ?? 0) || undefined,
    };
  }).filter((file) => file.path);
}

function readManifestFromRoot(rootPath: string) {
  const manifestPath = path.join(rootPath, "course-manifest.json");
  if (!fs.existsSync(manifestPath)) return {};
  return JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
}

function collectFiles(rootPath: string): CourseWorkspaceFile[] {
  const root = fs.realpathSync(rootPath);
  const files: CourseWorkspaceFile[] = [];
  const walk = (dir: string) => {
    if (files.length >= MAX_FILES) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (files.length >= MAX_FILES) return;
      if (entry.name.startsWith(".") || entry.name === "node_modules" || entry.name === "dist") continue;
      const fullPath = path.join(dir, entry.name);
      const real = fs.realpathSync(fullPath);
      if (!real.startsWith(root + path.sep) && real !== root) continue;
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!READABLE_EXTENSIONS.has(ext)) continue;
      const stat = fs.statSync(fullPath);
      if (stat.size > MAX_FILE_BYTES) continue;
      files.push({
        path: path.relative(root, fullPath).split(path.sep).join("/"),
        content: fs.readFileSync(fullPath, "utf-8"),
        size: stat.size,
      });
    }
  };
  walk(root);
  return files;
}

function buildIndex(body: Record<string, any>) {
  const rootPath = compact(body.rootPath);
  const rootManifest = rootPath ? readManifestFromRoot(rootPath) : {};
  const manifest = normalizeCourseManifest(Object.keys(asRecord(body.manifest)).length > 0 ? body.manifest : rootManifest);
  const files = rootPath ? collectFiles(rootPath) : normalizeVirtualFiles(body.files);
  return indexCourseWorkspace({ manifest, files });
}

export default function registerCourseWorkspaceRoutes(app: any, _ctx: any) {
  app.post("/course-workspace/index", async (c: any) => {
    const body = await readBody(c);
    try {
      const index = buildIndex(body);
      return c.json({
        ok: true,
        index,
        displayLabels: {
          courseWorkspace: "课程知识空间",
          note: "笔记",
          sourceRefs: "来源引用",
        },
      });
    } catch (error: any) {
      return c.json({ ok: false, error: "course_workspace_index_failed", message: error?.message || "unknown error" }, 400);
    }
  });

  app.post("/course-workspace/source-refs", async (c: any) => {
    const body = await readBody(c);
    try {
      const index = buildIndex(body);
      const sourceRefs = selectCourseSourceRefs(index, compact(body.topic), Number(body.limit ?? index.course.sourcePolicy.maxSourceRefsPerResource) || 3);
      return c.json({ ok: true, sourceRefs });
    } catch (error: any) {
      return c.json({ ok: false, error: "course_source_refs_failed", message: error?.message || "unknown error" }, 400);
    }
  });
}
```

- [ ] **Step 4: Register course workspace route**

Find the education-core route registration point by searching:

```powershell
rg "register.*Routes|routes/learnos|routes/profile|routes/page" plugins/education-core -g "*.ts"
```

Add:

```ts
import registerCourseWorkspaceRoutes from "./routes/course-workspace.ts";
```

And call it beside other education routes:

```ts
registerCourseWorkspaceRoutes(app, ctx);
```

Use the existing local convention. Do not register this route in unrelated chat/server route files.

- [ ] **Step 5: Run route tests**

Run:

```powershell
npx.cmd vitest run tests/learnos-course-workspace-routes.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add plugins/education-core/routes/course-workspace.ts tests/learnos-course-workspace-routes.test.ts
git commit -m "feat(learnos): expose course workspace routes"
```

## Task 5: Connect Source References to LearnOS Review

**Files:**
- Modify: `plugins/education-core/lib/learnos-control/types.ts`
- Modify: `plugins/education-core/lib/learnos-control/review-rules.ts`
- Modify: `plugins/education-core/routes/learnos.ts`
- Modify: `tests/learnos-routes.test.ts`
- Modify: `tests/learnos-control-loop.test.ts`

- [ ] **Step 1: Add failing tests for source-aware review**

Append to `tests/learnos-control-loop.test.ts`:

```ts
import { reviewResourceCandidate } from "../plugins/education-core/lib/learnos-control/review-rules.ts";

describe("LearnOS P1 source-aware review", () => {
  it("passes a resource with grounded course source references", () => {
    const review = reviewResourceCandidate({
      title: "智能体基础微练习",
      hasCourseSource: false,
      sourceRefs: [
        {
          sourceId: "chapters-01-foundations-lecture-md",
          filePath: "chapters/01-foundations/lecture.md",
          title: "智能体基础",
          chapterId: "01-foundations",
          kind: "lecture",
          grounding: "course",
          excerpt: "智能体需要感知环境并采取行动。",
          confidence: 0.82,
        },
      ],
      matchesLearnerProfile: true,
      difficulty: "fit",
      hallucinationRisk: "low",
      overloadRisk: "low",
    });

    expect(review.status).toBe("pass");
    expect(review.reasons[0]).toContain("课程来源");
  });

  it("downgrades general supplement refs when course source is required", () => {
    const review = reviewResourceCandidate({
      title: "Transformer QKV 补充解释",
      hasCourseSource: false,
      sourceRefs: [
        {
          sourceId: "general-supplement",
          filePath: "通用补充",
          title: "通用补充",
          chapterId: null,
          kind: "reference",
          grounding: "general_supplement",
          excerpt: "课程资料中暂未找到直接来源，资源只能作为通用补充草稿。",
          confidence: 0.2,
        },
      ],
      matchesLearnerProfile: true,
      difficulty: "fit",
      hallucinationRisk: "low",
      overloadRisk: "low",
    });

    expect(review.status).toBe("revise");
    expect(review.reasons.join(" ")).toContain("课程资料来源");
  });
});
```

Append to `tests/learnos-routes.test.ts`:

```ts
it("attaches accepted course source refs to generated resources", async () => {
  const app = new Hono();
  registerLearnOSRoutes(app, { pluginId: "education-core" });

  const sourceRefs = [
    {
      sourceId: "chapters-01-foundations-lecture-md",
      filePath: "chapters/01-foundations/lecture.md",
      title: "智能体基础",
      chapterId: "01-foundations",
      kind: "lecture",
      grounding: "course",
      excerpt: "智能体需要感知环境并采取行动。",
      confidence: 0.82,
    },
  ];

  const res = await app.request("http://plugin/learnos/resource-choice", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      studentId: "self",
      choiceId: "micro_practice",
      message: "我还是不理解智能体和模型的区别。",
      topic: "智能体",
      resourceGateMode: "strict_review",
      repeatedConfusionCount: 2,
      recentOfferCount: 0,
      evidenceCount: 2,
      sourceRefs,
    }),
  });

  const data = await res.json();
  expect(res.status).toBe(200);
  expect(data.result.resource.courseSourceRefs).toEqual(sourceRefs);
  expect(data.result.review.status).toBe("pass");
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run:

```powershell
npx.cmd vitest run tests/learnos-control-loop.test.ts tests/learnos-routes.test.ts
```

Expected: FAIL because LearnOS review does not yet understand `sourceRefs`.

- [ ] **Step 3: Add source ref type export to LearnOS control types**

Modify `plugins/education-core/lib/learnos-control/types.ts`:

```ts
export type { CourseSourceRef } from "../course-knowledge/types.ts";
```

- [ ] **Step 4: Update review rules**

Modify `plugins/education-core/lib/learnos-control/review-rules.ts`:

```ts
import type { CourseSourceRef } from "../course-knowledge/types.ts";
import { hasGroundedCourseSource } from "../course-knowledge/source-refs.ts";

export type LearnOSReviewStatus = "pass" | "partial" | "revise";

export interface ResourceCandidateReviewInput {
  title: string;
  hasCourseSource?: boolean;
  sourceRefs?: CourseSourceRef[];
  matchesLearnerProfile: boolean;
  difficulty: "too_easy" | "fit" | "too_hard";
  hallucinationRisk: "low" | "medium" | "high";
  overloadRisk: "low" | "medium" | "high";
}

export interface ResourceCandidateReview {
  status: LearnOSReviewStatus;
  title: string;
  reasons: string[];
  writeBoundary: string;
}

function compact(value: unknown, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function hasCourseGrounding(input: ResourceCandidateReviewInput) {
  if (Array.isArray(input.sourceRefs) && input.sourceRefs.length > 0) {
    return hasGroundedCourseSource(input.sourceRefs);
  }
  return input.hasCourseSource === true;
}

export function reviewResourceCandidate(input: ResourceCandidateReviewInput): ResourceCandidateReview {
  const reasons: string[] = [];

  if (!hasCourseGrounding(input)) {
    reasons.push("缺少课程资料来源，不能作为有依据的个性化资源。");
  }
  if (!input.matchesLearnerProfile) {
    reasons.push("资源没有贴合当前学习画像。");
  }
  if (input.difficulty === "too_hard") {
    reasons.push("难度过高，可能扩大挫败感。");
  }
  if (input.difficulty === "too_easy") {
    reasons.push("难度偏低，可能无法推动当前路径节点。");
  }
  if (input.hallucinationRisk === "medium") {
    reasons.push("存在中等幻觉风险，需要补来源或降级为讨论草稿。");
  }
  if (input.hallucinationRisk === "high") {
    reasons.push("存在高幻觉风险，不能推送给学习会话。");
  }
  if (input.overloadRisk === "medium") {
    reasons.push("资源负荷偏高，建议拆分学习动作。");
  }
  if (input.overloadRisk === "high") {
    reasons.push("资源负荷过高，应该拆成更小学习动作。");
  }

  if (reasons.length === 0) {
    return {
      status: "pass",
      title: compact(input.title, "学习资源"),
      reasons: ["资源通过课程来源和学习画像检查。"],
      writeBoundary: "可以挂到学习会话；画像与路径写入仍需独立证据。",
    };
  }

  return {
    status: reasons.some((reason) => /缺少课程资料|没有贴合|难度过高|高幻觉风险|负荷过高/.test(reason))
      ? "revise"
      : "partial",
    title: compact(input.title, "学习资源"),
    reasons,
    writeBoundary: "不允许写入稳定画像或路径，只能保留为待审资源草稿。",
  };
}
```

- [ ] **Step 5: Update LearnOS route body parsing**

Modify `plugins/education-core/routes/learnos.ts`.

Add import:

```ts
import type { CourseSourceRef } from "../lib/course-knowledge/types.ts";
```

Add helper near other helpers:

```ts
function parseSourceRefs(value: unknown): CourseSourceRef[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => asRecord(item)).map((record) => ({
    sourceId: compact(record.sourceId, "unknown-source"),
    filePath: compact(record.filePath, "通用补充"),
    title: compact(record.title, "课程来源"),
    chapterId: record.chapterId === null ? null : compact(record.chapterId, ""),
    kind: compact(record.kind, "reference") as CourseSourceRef["kind"],
    grounding: compact(record.grounding, "general_supplement") as CourseSourceRef["grounding"],
    excerpt: compact(record.excerpt, ""),
    confidence: Math.max(0, Math.min(1, Number(record.confidence ?? 0) || 0)),
  }));
}
```

In `/learnos/review`, pass:

```ts
sourceRefs: parseSourceRefs(body.sourceRefs),
```

In `/learnos/resource-choice`, before `reviewResourceCandidate`, add:

```ts
const sourceRefs = parseSourceRefs(body.sourceRefs);
```

Pass to review:

```ts
sourceRefs,
hasCourseSource: body.hasCourseSource === true,
```

Attach refs to the generated resource:

```ts
const resource = {
  ...buildLightweightResource({
    choiceId,
    topic: compact(body.topic),
    message: compact(body.message || body.learningSignal),
  }),
  courseSourceRefs: sourceRefs,
};
```

- [ ] **Step 6: Run tests**

Run:

```powershell
npx.cmd vitest run tests/learnos-control-loop.test.ts tests/learnos-routes.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add plugins/education-core/lib/learnos-control/types.ts plugins/education-core/lib/learnos-control/review-rules.ts plugins/education-core/routes/learnos.ts tests/learnos-control-loop.test.ts tests/learnos-routes.test.ts
git commit -m "feat(learnos): ground resource review in course sources"
```

## Task 6: Frontend Course Knowledge Space

**Files:**
- Modify: `plugins/education-core/routes/page.ts`
- Modify: `plugins/education-core/assets/education-page.js`
- Modify: `plugins/education-core/assets/education-page.css`
- Test: `tests/learnos-course-page-dom.test.ts`

- [ ] **Step 1: Write failing DOM test**

Create `tests/learnos-course-page-dom.test.ts`:

```ts
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";

function okJson(body: any) {
  return Promise.resolve({ ok: true, status: 200, json: async () => body });
}

describe("LearnOS course knowledge frontend", () => {
  it("renders course knowledge space, notes, chapters, and source refs in Chinese", async () => {
    const dom = new JSDOM(`
      <main>
        <section id="learnos-course-knowledge"></section>
      </main>
    `, {
      url: "http://localhost/api/plugins/education-core/page",
      runScripts: "dangerously",
      pretendToBeVisual: true,
    });

    (dom.window as any).fetch = vi.fn((url: string) => {
      if (url.includes("/course-workspace/index")) {
        return okJson({
          ok: true,
          displayLabels: { courseWorkspace: "课程知识空间", note: "笔记", sourceRefs: "来源引用" },
          index: {
            course: { title: "人工智能导论" },
            coverage: { fileCount: 3, noteCount: 1, chapterCount: 1, groundedFileCount: 3 },
            chapters: [
              {
                chapter: { id: "01-foundations", title: "人工智能基础" },
                noteSummary: "学生容易混淆智能体、环境和任务边界。",
                topics: ["智能体基础", "搜索"],
                files: [
                  { path: "chapters/01-foundations/jian.md", title: "第一章笔记", kind: "note" },
                  { path: "chapters/01-foundations/lecture.md", title: "智能体基础", kind: "lecture" },
                ],
              },
            ],
          },
        });
      }
      return okJson({ ok: true });
    });

    const script = fs.readFileSync(path.resolve("plugins", "education-core", "assets", "education-page.js"), "utf-8");
    dom.window.eval(script);
    dom.window.dispatchEvent(new dom.window.CustomEvent("learnos:test-course-knowledge"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const text = dom.window.document.body.textContent || "";
    expect(text).toContain("课程知识空间");
    expect(text).toContain("人工智能导论");
    expect(text).toContain("笔记");
    expect(text).toContain("来源引用");
    expect(text).toContain("智能体基础");
    expect(text).not.toContain("jian.md");
    expect(text).not.toContain("HanaAgent");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npx.cmd vitest run tests/learnos-course-page-dom.test.ts
```

Expected: FAIL because the frontend course knowledge renderer is not present.

- [ ] **Step 3: Add page container if missing**

Modify `plugins/education-core/routes/page.ts` and add this container in the LearnOS shell, near the existing course workspace/side panel area:

```html
<section id="learnos-course-knowledge" class="learnos-course-knowledge" aria-label="课程知识空间"></section>
```

- [ ] **Step 4: Add frontend renderer**

Modify `plugins/education-core/assets/education-page.js` by adding these helpers near existing LearnOS render helpers:

```js
function displayFileKind(kind) {
  if (kind === "note") return "笔记";
  if (kind === "lecture") return "讲义";
  if (kind === "exercise") return "练习";
  if (kind === "case") return "案例";
  if (kind === "reading") return "阅读";
  if (kind === "syllabus") return "大纲";
  return "资料";
}

function safeVisiblePath(file) {
  if (!file || file.kind === "note") return displayFileKind(file && file.kind);
  return String(file.title || "").trim() || displayFileKind(file.kind);
}

function renderLearnOSCourseKnowledge(payload) {
  const root = byId("learnos-course-knowledge");
  if (!root) return;
  const index = payload && payload.index ? payload.index : {};
  const course = index.course || {};
  const coverage = index.coverage || {};
  const chapters = Array.isArray(index.chapters) ? index.chapters : [];
  root.innerHTML = [
    '<div class="learnos-kicker">课程知识空间</div>',
    '<div class="learnos-course-head">',
    '<h2>' + escapeHtml(course.title || "未选择课程") + '</h2>',
    '<span>' + escapeHtml(String(coverage.fileCount || 0)) + ' 份资料</span>',
    '<span>' + escapeHtml(String(coverage.noteCount || 0)) + ' 条笔记</span>',
    '<span>来源引用</span>',
    '</div>',
    '<div class="learnos-course-chapters">',
    chapters.map(function (chapter) {
      const files = Array.isArray(chapter.files) ? chapter.files : [];
      return [
        '<article class="learnos-course-chapter">',
        '<h3>' + escapeHtml((chapter.chapter && chapter.chapter.title) || "未命名章节") + '</h3>',
        '<p>' + escapeHtml(chapter.noteSummary || "本章还没有笔记摘要。") + '</p>',
        '<div class="learnos-topic-row">',
        (Array.isArray(chapter.topics) ? chapter.topics : []).slice(0, 5).map(function (topic) {
          return '<span>' + escapeHtml(topic) + '</span>';
        }).join(""),
        '</div>',
        '<ul>',
        files.slice(0, 6).map(function (file) {
          return '<li><strong>' + escapeHtml(displayFileKind(file.kind)) + '</strong><span>' + escapeHtml(safeVisiblePath(file)) + '</span></li>';
        }).join(""),
        '</ul>',
        '</article>',
      ].join("");
    }).join(""),
    '</div>',
  ].join("");
}

async function loadLearnOSCourseKnowledge() {
  const base = pluginBasePath();
  const data = await postJson(apiUrl(base, "/course-workspace/index"), {
    manifest: {
      courseId: "ai-intro",
      title: "人工智能导论",
      discipline: "计算机与人工智能",
      chapters: [
        { id: "01-foundations", title: "人工智能基础", objectives: [], prerequisites: [] },
      ],
    },
    files: [
      { path: "chapters/01-foundations/jian.md", content: "# 第一章笔记\n学生容易混淆智能体、环境和任务边界。" },
      { path: "chapters/01-foundations/lecture.md", content: "# 智能体基础\n智能体需要感知环境并采取行动。" },
      { path: "chapters/01-foundations/exercises.md", content: "# 练习\n区分智能体、环境、动作。" },
    ],
  });
  renderLearnOSCourseKnowledge(data);
}

window.addEventListener("learnos:test-course-knowledge", function () {
  loadLearnOSCourseKnowledge().catch(function (error) {
    console.warn("LearnOS course knowledge render failed", error);
  });
});
```

- [ ] **Step 5: Add CSS**

Append to `plugins/education-core/assets/education-page.css`:

```css
.learnos-course-knowledge {
  display: grid;
  gap: 12px;
}

.learnos-course-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.learnos-course-head h2 {
  margin: 0;
  font-size: 18px;
}

.learnos-course-head span {
  border: 1px solid var(--border, #d0d7de);
  border-radius: 999px;
  padding: 3px 8px;
  font-size: 12px;
  color: var(--muted-foreground, #64748b);
}

.learnos-course-chapters {
  display: grid;
  gap: 10px;
}

.learnos-course-chapter {
  border: 1px solid var(--border, #d0d7de);
  border-radius: 8px;
  padding: 12px;
  background: var(--background, #fff);
}

.learnos-course-chapter h3 {
  margin: 0 0 6px;
  font-size: 15px;
}

.learnos-course-chapter p {
  margin: 0;
  color: var(--muted-foreground, #64748b);
  line-height: 1.6;
}

.learnos-topic-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.learnos-topic-row span {
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent, #2563eb) 10%, transparent);
  padding: 2px 7px;
  font-size: 12px;
}

.learnos-course-chapter ul {
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
  display: grid;
  gap: 6px;
}

.learnos-course-chapter li {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
}
```

- [ ] **Step 6: Run DOM test**

Run:

```powershell
npx.cmd vitest run tests/learnos-course-page-dom.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add plugins/education-core/routes/page.ts plugins/education-core/assets/education-page.js plugins/education-core/assets/education-page.css tests/learnos-course-page-dom.test.ts
git commit -m "feat(learnos): render course knowledge space"
```

## Task 7: Demo Course Pack

**Files:**
- Create: `docs/learnos/demo-course/ai-intro/course-manifest.json`
- Create: `docs/learnos/demo-course/ai-intro/chapters/01-foundations/jian.md`
- Create: `docs/learnos/demo-course/ai-intro/chapters/01-foundations/lecture.md`
- Create: `docs/learnos/demo-course/ai-intro/chapters/01-foundations/exercises.md`
- Create: `docs/learnos/demo-course/ai-intro/chapters/01-foundations/cases.md`
- Create: `docs/learnos/demo-course/ai-intro/chapters/02-representation/jian.md`
- Create: `docs/learnos/demo-course/ai-intro/chapters/02-representation/lecture.md`
- Create: `docs/learnos/demo-course/ai-intro/chapters/02-representation/exercises.md`
- Create: `docs/learnos/demo-course/ai-intro/chapters/02-representation/readings.md`
- Test: `tests/learnos-course-workspace-routes.test.ts`

- [ ] **Step 1: Add route test for demo course pack**

Append to `tests/learnos-course-workspace-routes.test.ts`:

```ts
it("indexes the bundled AI introduction demo course", async () => {
  const app = new Hono();
  registerCourseWorkspaceRoutes(app, { pluginId: "education-core" });

  const demoRoot = path.resolve("docs", "learnos", "demo-course", "ai-intro");
  const res = await app.request("http://plugin/course-workspace/index", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath: demoRoot }),
  });

  const data = await res.json();
  expect(res.status).toBe(200);
  expect(data.index.course.title).toBe("人工智能导论");
  expect(data.index.coverage.chapterCount).toBe(2);
  expect(data.index.coverage.noteCount).toBe(2);
  expect(data.index.coverage.fileCount).toBeGreaterThanOrEqual(8);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
npx.cmd vitest run tests/learnos-course-workspace-routes.test.ts
```

Expected: FAIL because the demo course files do not exist.

- [ ] **Step 3: Create manifest**

Create `docs/learnos/demo-course/ai-intro/course-manifest.json`:

```json
{
  "courseId": "ai-intro",
  "title": "人工智能导论",
  "discipline": "计算机与人工智能",
  "level": "undergraduate",
  "description": "面向计算机、人工智能和电子信息相关专业本科生的人工智能基础课程，用于 LearnOS 个性化学习闭环演示。",
  "chapters": [
    {
      "id": "01-foundations",
      "title": "人工智能基础与智能体",
      "objectives": [
        "解释人工智能、智能体、环境和任务之间的关系",
        "区分规则系统、搜索系统和学习系统的基本边界",
        "用学习目标描述一个可评估的智能任务"
      ],
      "prerequisites": [
        "离散数学基础",
        "基础程序设计经验"
      ]
    },
    {
      "id": "02-representation",
      "title": "知识表示与特征",
      "objectives": [
        "说明表示方式如何影响模型求解效果",
        "比较符号表示、向量表示和特征工程的适用场景",
        "识别数据表示中的偏差和信息损失"
      ],
      "prerequisites": [
        "人工智能基础与智能体"
      ]
    }
  ],
  "sourcePolicy": {
    "requireCourseSourceForPush": true,
    "allowGeneralSupplement": true,
    "maxSourceRefsPerResource": 3
  }
}
```

- [ ] **Step 4: Create chapter 1 files**

Create `docs/learnos/demo-course/ai-intro/chapters/01-foundations/jian.md`:

```md
# 第一章笔记

学生常见混淆点：

- 把智能体等同于单个模型，而忽略环境、动作和反馈。
- 把人工智能理解成固定答案生成，而不是任务求解过程。
- 不会把学习目标转化为可观察的行为证据。

教学提示：如果学生反复问“智能体到底是什么”，先让学生用一个生活场景说出环境、感知、动作和目标，再进入算法或模型。
```

Create `docs/learnos/demo-course/ai-intro/chapters/01-foundations/lecture.md`:

```md
# 人工智能基础与智能体

人工智能系统可以被理解为在特定环境中完成任务的系统。智能体需要感知环境、形成内部状态或策略，并选择动作影响环境。

## 智能体

智能体不是单个模型。它包含任务目标、环境输入、行动空间、评价反馈和可能的学习机制。

## 搜索与学习

搜索强调在状态空间中寻找可行路径。学习强调从数据、反馈或经验中改进行为。

## 课程小结

判断一个系统是否体现智能体思想，可以检查它是否具有环境、感知、动作、目标和反馈。
```

Create `docs/learnos/demo-course/ai-intro/chapters/01-foundations/exercises.md`:

```md
# 第一章练习

1. 用“校园导航助手”举例，分别写出环境、感知、动作和目标。
2. 判断一个只会输出固定问候语的程序是否是智能体，并说明理由。
3. 说明搜索系统和学习系统在改进行为方式上的差异。
```

Create `docs/learnos/demo-course/ai-intro/chapters/01-foundations/cases.md`:

```md
# 第一章案例

## 个性化学习助手

一个学习助手观察学生提问、练习错误和资源反馈，然后调整讲解顺序。它的环境是学习会话，感知包括学生消息和练习结果，动作包括追问、讲解、生成练习和调整路径，目标是提高学生对课程知识点的掌握。
```

- [ ] **Step 5: Create chapter 2 files**

Create `docs/learnos/demo-course/ai-intro/chapters/02-representation/jian.md`:

```md
# 第二章笔记

学生常见混淆点：

- 认为表示只是数据格式，而不是影响模型可学习性的关键选择。
- 不区分符号表示、向量表示和人工特征。
- 忽视表示过程中的信息损失和偏差。

教学提示：先让学生比较同一个对象的文字描述、表格特征和向量表示，再讨论模型为什么会受到表示方式影响。
```

Create `docs/learnos/demo-course/ai-intro/chapters/02-representation/lecture.md`:

```md
# 知识表示与特征

知识表示决定系统如何保存、检索和处理信息。不同表示会改变问题的可计算性、泛化能力和解释性。

## 符号表示

符号表示适合表达清晰规则、关系和逻辑结构，但对噪声和模糊模式不够灵活。

## 向量表示

向量表示适合统计学习和神经网络处理，可以表达相似性和连续变化，但解释性较弱。

## 特征工程

特征工程把原始数据转化为更适合模型学习的输入。好的特征能降低学习难度，差的特征会引入偏差。
```

Create `docs/learnos/demo-course/ai-intro/chapters/02-representation/exercises.md`:

```md
# 第二章练习

1. 对“学生学习状态”设计三种表示：文字描述、表格特征、向量特征。
2. 说明为什么同一份数据在不同表示下可能产生不同模型效果。
3. 找出一个表示设计可能带来的偏差，并提出改进方式。
```

Create `docs/learnos/demo-course/ai-intro/chapters/02-representation/readings.md`:

```md
# 第二章拓展阅读

推荐主题：

- 知识图谱中的实体与关系表示。
- 机器学习中的特征工程。
- 表示学习与深度神经网络。
- 数据偏差如何通过表示进入模型。
```

- [ ] **Step 6: Run demo course test**

Run:

```powershell
npx.cmd vitest run tests/learnos-course-workspace-routes.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add docs/learnos/demo-course/ai-intro tests/learnos-course-workspace-routes.test.ts
git commit -m "docs(learnos): add demo AI course knowledge pack"
```

## Task 8: Full P1 Verification

**Files:**
- No new source files expected.
- Only update tests if selectors or route registration differ from actual local conventions.

- [ ] **Step 1: Run P1 focused tests**

Run:

```powershell
npx.cmd vitest run tests/learnos-course-manifest.test.ts tests/learnos-course-indexer.test.ts tests/learnos-source-refs.test.ts tests/learnos-course-workspace-routes.test.ts tests/learnos-course-page-dom.test.ts
```

Expected: PASS.

- [ ] **Step 2: Run P0 regression tests**

Run:

```powershell
npx.cmd vitest run tests/learnos-control-policy.test.ts tests/learnos-control-loop.test.ts tests/learnos-routes.test.ts tests/learnos-page-dom.test.ts
```

Expected: PASS.

- [ ] **Step 3: Run education matrix**

Run:

```powershell
npm.cmd run test:education
```

Expected: PASS.

- [ ] **Step 4: Run typecheck**

Run:

```powershell
npm.cmd run typecheck
```

Expected: PASS.

- [ ] **Step 5: Build renderer**

Run:

```powershell
npm.cmd run build:renderer
```

Expected: PASS.

- [ ] **Step 6: Browser QA**

Start renderer:

```powershell
npm.cmd run dev:renderer -- --host 127.0.0.1
```

Verify in browser:

- Course knowledge space appears as a learning workspace, not a course builder backend.
- The demo course "人工智能导论" is visible.
- Chapters, topics, and source coverage are visible.
- `jian.md` is not shown; the UI says "笔记".
- A generated resource can display source references.
- A resource with only "通用补充" is visibly weaker than a course-grounded resource.
- The main UI still hides Hana/Hanako/upstream metadata outside About/Credits.

- [ ] **Step 7: Final P1 commit**

If verification required final fixes:

```powershell
git add plugins/education-core tests docs/learnos/demo-course docs/superpowers/plans/2026-06-17-learnos-p1-course-knowledge-space.md
git commit -m "test(learnos): verify P1 course knowledge space"
```

## Self-Review Checklist

Spec coverage:

- Competition requirement for at least one complete course knowledge/document input: Task 7.
- Education-context course workspace instead of generic file panel: Tasks 2, 4, 6.
- Backend `jian.md` retained while frontend says "笔记": Tasks 2, 4, 6, 7.
- Resource generation grounded by course materials and source refs: Tasks 3, 5.
- Review mechanism prevents fake course-grounding: Tasks 3, 5.
- P0 control loop protected from uncontrolled P1 expansion: Task 0 and Task 5.
- Frontend remains demo-friendly without Hana-visible branding: Tasks 6 and 8.

Placeholder scan:

- No deferred placeholder markers are present.
- No unfinished task markers are present.
- Every task has concrete files, code, commands, and expected results.

Type consistency:

- `CourseSourceRef` is defined once in `course-knowledge/types.ts`.
- LearnOS control re-exports or imports `CourseSourceRef` instead of duplicating it.
- `sourceRefs` is optional in review input to preserve P0 `hasCourseSource` compatibility.
- Frontend displays `note` files as "笔记" and never displays the literal internal filename for note rows.

Complexity rating:

- Scoped P1: 7/10.
- If expanded into full RAG/vector search/knowledge graph/course builder: 8.5-9/10 and likely too risky before the competition demo is stable.

Execution warning:

- The current project may show Chinese mojibake in PowerShell output even when files are UTF-8. Verify Chinese in browser and by reading files with UTF-8-aware tooling before rewriting large Chinese strings.
- The worktree may already contain P0 changes. Before executing this plan, run `git status --short` and inspect diffs for files touched by P0. Work with existing changes; do not revert user or parallel-agent work.
