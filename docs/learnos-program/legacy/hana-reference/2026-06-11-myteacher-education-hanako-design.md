# MyTeacher Education Hanako Design Spec

## 1. Summary

MyTeacher is a Hanako/HanaAgent education edition focused on higher education and computer/AI teaching scenarios. The product goal is not to build a reduced agent from scratch, but to retain the original HanaAgent capability surface and reinterpret it around teaching workflows: student profiling, personalized path planning, assessment, resource orchestration, and bridge-based delivery.

The implementation baseline is `D:\openhanako-main` version `0.306.1`. `D:\HanakoPro-main` is a secondary reference for mature implementations in memory, bridge, and renderer details, but it is not the primary integration base.

This spec fills the design gap left open in the existing workspace docs: it turns the already-approved architecture conclusions into a concrete product-level design that an implementation plan can execute against.

## 2. Source Of Truth

The current workspace contains overlapping design materials. Their authority is:

1. `docs/20260610-012937-mini-hanako-design/FINAL-总结.md`
2. `docs/20260610-012937-mini-hanako-design/06-代码架构-审核问题.md`
3. `docs/20260610-012937-mini-hanako-design/03-automation机制分析.md`
4. `docs/20260610-012937-mini-hanako-design/04-工具矩阵-教育版最终.md`
5. `docs/20260610-012937-mini-hanako-design/README.md`
6. `docs/20260610-012937-mini-hanako-design/05-全局蓝图.md`

When these files conflict, implementation follows the first file in the list above.

The main corrected conclusion is storage:

- Old wording in some docs still says `SQLite` as the primary store.
- The final approved storage design is `JSONL + facts.db`, matching original HanaAgent behavior.
- This spec treats `JSONL + facts.db` as mandatory and overrides all remaining `SQLite-first` wording in older summaries.

## 3. Product Goal

The product must support a teacher-facing AI agent system that can:

- preserve the original HanaAgent general capabilities;
- model a student over time through memory and experience accumulation;
- plan personalized learning paths;
- assess learning effects and update the profile/path loop;
- orchestrate multiple subagents to generate educational resources;
- deliver those resources through desktop and bridge channels such as QQ/WeChat style flows.

Success means the product can complete an end-to-end education loop:

1. accept a student learning goal;
2. read profile and past experience;
3. generate a path and task list;
4. orchestrate materials;
5. deliver results;
6. observe outcomes and write them back into memory/profile state.

## 4. Non-Goals

The first education edition does not aim to:

- replace the HanaAgent core with a new architecture;
- introduce a separate education-only runtime or second application shell;
- make multimedia generation a built-in core subsystem;
- redesign all desktop UI before backend education logic exists;
- create a new standalone relational business database for education entities;
- preserve the `computer` tool in the education product surface.

These are deliberate exclusions, not placeholders.

## 5. Architecture Decision

### 5.1 Chosen Approach

The product keeps the original monolithic HanaAgent application structure and adds education logic as a full-access plugin.

Chosen structure:

- core product runtime stays in the original `core/`, `lib/`, `server/`, `shared/`, `desktop/` flow;
- education business logic lives in `plugins/education-core/`;
- product-level gating hides or removes capabilities inappropriate for the education edition;
- bridge, workflow, subagent, memory, and session systems are reused rather than rebuilt.

### 5.2 Alternatives Considered

#### Option A: Directly fork and embed education logic into core modules

Pros:

- fastest first patching path;
- simplest runtime wiring;
- fewer plugin boundaries to cross.

Cons:

- would quickly pollute `core/agent.ts`, memory modules, and bridge routes with domain-specific business logic;
- makes future upstream sync from `openhanako-main` much harder;
- makes education-specific testing harder because behavior is smeared across the core.

#### Option B: Split into a new layered architecture with an education engine and a core engine

Pros:

- looks architecturally clean on paper;
- education logic is isolated in theory.

Cons:

- duplicates the plugin system’s job;
- creates additional layer contracts before the product has validated business behavior;
- adds structural work without delivering teaching value.

#### Option C: Keep the monolith and attach education logic as a full-access plugin

Pros:

- matches already approved architectural conclusions;
- keeps the original core mostly clean;
- uses an extension model the product already supports;
- keeps product evolution incremental instead of rewrite-driven.

Cons:

- requires careful plugin runtime contracts;
- some host surfaces still need small core patches for product gating and richer event integration.

Option C is selected.

## 6. Baseline Code Strategy

`D:\openhanako-main` is the primary code baseline because:

- its version matches the analyzed documentation;
- its file layout aligns with the current reverse-engineering notes in `docs/3-architecture-deep-analysis.md`;
- it already contains the plugin runtime, bridge routes, channel router, memory modules, and tool categories we need.

`D:\HanakoPro-main` is a reference-only source for:

- memory store and compile details under `lib/memory/`;
- bridge implementation details under `lib/bridge/`;
- renderer patterns under `desktop/src/react/`.

Where both codebases differ, we favor `openhanako-main` compatibility first and port `HanakoPro-main` ideas only when they clearly improve the education edition without changing the product’s approved direction.

## 7. Product Capability Matrix

The education edition keeps the original tool category model:

- `CORE`
- `STANDARD`
- `OPTIONAL`
- `GLOBAL`

The education edition product surface retains 35 tools and removes 1:

- retained: all core, all standard, all optional;
- removed from the education product surface: `computer`.

Important implications:

- tool governance remains centralized in `shared/tool-categories.ts`;
- the education product must not fork the category model itself;
- product gating must happen through configuration/runtime filtering, not by rewriting tool semantics;
- optional defaults remain aligned with the original approved defaults unless the education product explicitly overrides them through a product profile.

## 8. Education Domain Boundary

The education domain is not a separate engine. It is a bounded plugin subsystem that owns:

- student profile extraction and persistence;
- learning path planning;
- assessment result persistence and synthesis;
- education-specific event emission and subscription;
- multi-agent orchestration for educational assets;
- education-facing plugin routes and UI pages.

The core runtime continues to own:

- model routing;
- session lifecycle;
- memory infrastructure;
- bridge transport;
- tool registration and sandboxing;
- plugin lifecycle;
- desktop shell and websocket transport.

Boundary rule:

- if a feature is useful for arbitrary HanaAgent products, it belongs in core;
- if a feature exists because this is an education product, it belongs in the education plugin.

## 9. Data Model

### 9.1 Canonical Storage Layout

The education edition uses the original storage model:

- conversations: JSONL session files;
- memory facts: `facts.db`;
- compiled memory outputs: markdown files generated by memory compilation;
- pinned memory: JSON in agent data;
- education plugin state: JSON files under the plugin data directory.

No `education.db` is introduced in v1.

### 9.2 Why JSON + facts.db Instead Of A New Business DB

The approved architecture already relies on:

- JSONL for session history;
- `facts.db` for searchable memory facts;
- file-based agent/plugin state for extension features.

The education entities are domain objects with moderate complexity but do not yet justify a second relational schema. Reusing file-based plugin data plus `facts.db` search integration keeps:

- migration cost lower;
- plugin portability higher;
- core coupling lower;
- upstream baseline compatibility stronger.

### 9.3 Plugin Data Shape

The plugin owns a data tree like:

```text
plugins/education-core/data/
  students/
    <studentId>/
      profile.json
      profile-history/
      paths/
      assessments/
      resources/
```

Expected records:

- `profile.json`: latest structured student profile snapshot;
- `profile-history/*`: prior profile revisions for audit and rollback;
- `paths/*.json`: generated learning paths and status snapshots;
- `assessments/*.json`: assessment runs and derived mastery data;
- `resources/*.json`: orchestration metadata for generated packs.

### 9.4 Facts Integration

Education entities must write a searchable shadow into `facts.db` when the data is useful for retrieval in future sessions.

Examples:

- stable student traits;
- long-term weak points;
- teaching methods proven effective;
- recurring misconceptions;
- durable interest signals.

Facts must remain compact, searchable, and cross-session useful. Raw business state stays in plugin JSON; memory-facing projections go into `facts.db`.

## 10. Student Profile Design

### 10.1 Purpose

The student profile is the stable working model that drives personalization. It is not only a chat summary and not only a memory record.

It must capture at least:

- knowledge foundation;
- cognitive style;
- common mistakes or fragile concepts;
- current learning progress;
- interest direction;
- learning habits.

### 10.2 Inputs

The profile extractor can read from:

- current and historical session content;
- rolling summaries and compiled memory;
- pinned memory;
- assessment results;
- teacher-provided explicit corrections.

### 10.3 Outputs

A profile update produces:

- the new structured profile snapshot;
- a diff against the previous snapshot;
- a compact memory projection for searchable facts;
- optional pinned memory candidates if the change is highly durable;
- an `education.profile.updated` event.

### 10.4 Update Policy

Profile updates must be:

- incremental, not full rewrites on every turn;
- versioned for auditability;
- conservative about long-term traits;
- able to distinguish stable traits from transient session noise.

## 11. Learning Path Design

### 11.1 Purpose

The learning path turns profile state and a teaching goal into a sequence of executable study tasks.

### 11.2 Required Inputs

A path planner reads:

- student profile;
- target topic, course, or competency goal;
- current mastery assumptions;
- teacher constraints such as deadline, difficulty target, or material preference.

### 11.3 Output Form

The output is:

- a structured path object with ordered steps;
- step-level prerequisites and completion state;
- resource requirements for each step;
- a projected `todo_write` task list for immediate execution.

### 11.4 Design Rule

The path planner owns the path state machine. `todo_write` is only a projection layer for the current actionable list and must not become the source of truth.

## 12. Assessment Design

### 12.1 Purpose

Assessment closes the loop between instruction and adaptation.

### 12.2 Inputs

Assessments may consume:

- question responses;
- code execution results;
- teacher scoring;
- inferred misunderstanding patterns from dialogue.

### 12.3 Outputs

An assessment run writes:

- a stored assessment record;
- mastery updates;
- identified weak concepts and error patterns;
- path adjustment recommendations;
- an `education.assessment.done` event.

### 12.4 Coupling Rule

Assessment can influence profile and path state, but it must do so through explicit domain updates, not by mutating arbitrary memory records directly.

## 13. Orchestration Design

### 13.1 Purpose

Resource orchestration is the multi-agent teaching production layer.

### 13.2 Main Flow

For a learning request:

1. main agent resolves student and goal;
2. education plugin loads profile and relevant experience;
3. orchestration layer determines needed outputs;
4. subagents and, when necessary, workflow nodes produce assets;
5. outputs are staged through `stage_files`;
6. user-facing delivery happens through desktop and optionally bridge;
7. the result is recorded as reusable experience.

### 13.3 Role Model

Typical roles include:

- lesson-plan agent;
- exercise agent;
- concept-map agent;
- coding-example agent;
- media-script agent.

The exact number of subagents is dynamic. The orchestration layer chooses the minimum viable set for the request.

### 13.4 Delivery Rule

All deliverables must be normalized through SessionFile/staged file flows. No education tool should invent a parallel delivery protocol.

## 14. Automation Design

### 14.1 Chosen Model

Automation in the education edition is dual-driven:

- time-driven scheduling remains the original `at/every/cron` model;
- event-driven scheduling is added for education workflows.

### 14.2 Event Layer

The education plugin introduces domain events such as:

- `education.profile.updated`
- `education.assessment.done`
- `education.resource_pack.ready`

These domain events may trigger:

- new task suggestions;
- notification delivery;
- path adjustments;
- background agent runs;
- resource follow-up generation.

### 14.3 Integration Rule

The first implementation preference is plugin-level EventBus subscription. Core scheduler patches are allowed only when persistence or replay semantics require them.

### 14.4 Stability Constraint

Original time-driven automation semantics must not regress. Education event logic is additive, not a rewrite of the existing scheduler.

## 15. Bridge And Channel Design

### 15.1 Chosen Routing Model

Bridge traffic follows the original approved path:

- default mode: bridge routes directly to the main education agent;
- group or multi-agent collaboration mode: bridge traffic may enter a channel when that channel is explicitly activated for the conversation.

This avoids making every bridge conversation pay the complexity cost of channel-first routing.

### 15.2 Delivery Model

Bridge is responsible for transport, not business orchestration.

The education domain decides:

- what to send;
- when to send it;
- which session or student it belongs to.

Bridge decides:

- how platform-specific transport occurs;
- how media is normalized for the target platform;
- how session attachment and route recovery behave.

### 15.3 Expected User Experience

The system must support:

- student questions from bridge platforms;
- proactive reminders;
- resource package delivery;
- agent-mediated follow-up after assessment or path changes.

## 16. UI Design

### 16.1 Chosen Strategy

The first education UI uses plugin pages, not a full renderer rewrite.

Why:

- it keeps the first backend/logic milestone independent from a full desktop redesign;
- it matches the approved “UI later” conclusion;
- it allows education-specific surfaces without destabilizing the main chat experience.

### 16.2 First-Class Education Views

The product needs UI for:

- student profile view;
- learning path view;
- assessment history and mastery changes;
- orchestration status for generated resource packs.

### 16.3 Placement Rule

Phase 1:

- plugin pages own these views.

Later phases:

- widgets or integrated shell surfaces may be added once the data model and user flow are stable.

## 17. Error Handling

The education edition must follow the host application’s existing error reporting model.

Rules:

- plugin domain errors use structured results and actionable user-facing text;
- host/runtime failures continue to flow through the original error bus infrastructure;
- bridge delivery failures do not corrupt education domain state;
- profile/path/assessment writes must be atomic at the file level;
- partial orchestration outputs must either be explicitly marked partial or withheld from final delivery.

Education-specific recoverable failures include:

- missing student identifier;
- malformed profile file;
- incompatible bridge media capability;
- failed subagent branch during pack generation;
- assessment result without a mapped path target.

Each of these must degrade gracefully and preserve auditability.

## 18. Security And Permissions

The education edition inherits the original sandbox and permission model.

Additional rules:

- education plugin is `full-access`, but only because it needs file persistence, session integration, bridge orchestration, and multi-tool coordination;
- its business state must still stay inside plugin-owned data directories unless the host explicitly stages or projects data elsewhere;
- any bridge-triggered actions must continue to respect owner/visitor policy;
- staged deliverables must use existing session file registration and not bypass host controls.

## 19. Testing Strategy

The design is acceptable only if it can be validated across five layers:

### 19.1 Baseline Compatibility

- tool category tests;
- plugin runtime tests;
- session JSONL tests.

### 19.2 Memory And Profile

- fact search behavior;
- memory ticker orchestration;
- pinned memory behavior;
- profile projection correctness.

### 19.3 Planning And Assessment

- subagent and workflow integration;
- session summary compatibility;
- path planner and assessment loop consistency.

### 19.4 Automation

- original automation tool regression coverage;
- deferred delivery behavior;
- event-triggered follow-up behavior.

### 19.5 Bridge And UI

- bridge message routing;
- channel trigger behavior;
- plugin UI contribution rendering;
- renderer store synchronization for bridge state.

## 20. Acceptance Criteria

The design is considered fulfilled when the first delivery can do all of the following:

1. create or reuse an education agent built on the original HanaAgent baseline;
2. analyze a student into a structured profile with searchable projections;
3. generate a learning path and actionable task list;
4. run an assessment and feed the result back into profile/path state;
5. orchestrate at least one multi-agent educational resource pack;
6. deliver outputs through SessionFile and bridge-compatible flows;
7. trigger at least one event-driven education automation without breaking original time-based automation;
8. expose education pages through plugin UI surfaces.

## 21. Explicit Deferrals

The following are intentionally deferred after the first education spec scope:

- built-in video or animation generation as a core runtime capability;
- full desktop shell redesign around education workflows;
- second-generation education-specific analytics or reporting dashboards;
- replacing JSON plugin state with a dedicated relational database.

These are deferred because they are downstream of the core education loop, not prerequisites for it.

## 22. Review Notes

This spec supersedes the “空缺待填” state in the older education design bundle for:

- profile engine design;
- learning path design;
- assessment loop design;
- orchestration design;
- education event-driven automation design;
- bridge and UI integration strategy.

It does not supersede the already-approved macro decisions from the original design bundle. It refines them into an implementation-ready design target.
