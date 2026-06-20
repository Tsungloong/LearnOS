# LearnOS

LearnOS is a local-first teaching agent system for auditable personalized learning loops. It organizes the local agent runtime, memory, tools, plugins, course materials, and a learning workspace around one demo-friendly flow: detect learning signals, update a learner profile, plan next steps, record assessment evidence, suggest resources, and inject a one-shot teaching strategy only after the learner accepts it.

[中文](README.md)

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey.svg)](https://github.com/liliMozi/openhanako/releases)

## Product Position

LearnOS is not a general chatbot with education features attached. Its product center is the learning record: courses, knowledge points, practice, assessment evidence, reflection, and next-step planning. Chat remains an interaction surface, but structured learning state is carried by profiles, paths, assessments, resource suggestions, and reviewable sidecar events.

The current demo target is a simple teaching agent loop:

1. The learner provides a real learning signal, such as confusion about TypeScript generic constraints.
2. LearnOS extracts a learner profile from the current dialogue or an explicit learning form.
3. LearnOS creates an executable learning path and assessment record.
4. LearnOS produces resource suggestions with review boundaries.
5. When the learner accepts a suggestion, LearnOS registers a one-shot teaching strategy for the next turn instead of permanently rewriting the base assistant persona.

## Demo Path

Recommended demo flow:

1. Launch LearnOS and open the learning workspace.
2. Enter a learning goal, topic, and concrete blocker.
3. Run the one-click update to show profile, path, assessment, and resource suggestion.
4. Accept a suggestion and show the generated one-shot teaching strategy.
5. Open the course knowledge area and show the AI Introduction demo course.
6. Explain the audit boundary: temporary suggestion, education profile projection, and long-term memory are separate layers.

## Core Capabilities

**Learner Profile**  
Extracts goals, subjects, knowledge base, mastery, weaknesses, error patterns, cognitive style, and preferences from conversation and evidence.

**Learning Path**  
Turns the profile, goal, and current progress into executable review, practice, and assessment steps.

**Assessment Evidence**  
Normalizes exercise, quiz, code, or reflection evidence into mastery updates and feeds them back into the profile and path.

**Resource Suggestions**  
Creates reviewable suggestions such as lesson documents, concept maps, exercises, reading lists, and coding cases. Suggestions are assistance, not automatic push content.

**One-Shot Teaching Strategy**  
Accepted sidecar suggestions affect the next dialogue turn once, then become consumed audit events.

**Course Knowledge Space**  
Course manifests, chapter files, notes, lectures, exercises, and cases can be indexed for demo grounding. Internal filenames such as `jian.md` are shown to users as notes.

**Local-First Runtime**  
Desktop, server, sessions, files, plugins, and bridge adapters run locally. LearnOS uses its own runtime home, with legacy homes kept only for compatibility migration.

## Development

```bash
npm install
npm run dev:renderer
npm run start:vite
```

Useful verification commands:

```bash
npm run test:education
npx vitest run tests/education-agent-loop.test.ts
npx vitest run tests/learnos-source-package-identity.test.ts
npm run typecheck
npm run build:renderer
```

On Windows, use `npm.cmd` / `npx.cmd` if needed.

## Source Layout

```text
core/           Core orchestration for agents, sessions, models, and plugins
desktop/        Electron and React frontend
server/         Hono HTTP + WebSocket server
hub/            Event bus, channel routing, and background scheduling
plugins/        Built-in plugins; teaching core lives in plugins/education-core
shared/         Cross-process protocols and runtime paths
lib/            Memory, files, sandboxing, bridge, and utility libraries
docs/           LearnOS plans, product boundary, demo course, and migration notes
tests/          Vitest test suite
scripts/        Build, packaging, smoke, and release helpers
```

## Compatibility

LearnOS is being promoted from a general local agent runtime into an education-first product mainline. The source tree still contains a HanaAgent / OpenHanako compatibility layer: legacy CLI aliases, data-home migration, some internal filenames, and historical reference documents. These compatibility surfaces protect existing user data and plugin behavior; they do not define the current LearnOS product model.

For source-package review and demos, start with:

- [PRODUCT.md](PRODUCT.md)
- [docs/learnos-program/product-boundaries/education-product-boundary.md](docs/learnos-program/product-boundaries/education-product-boundary.md)
- [docs/learnos-program/roadmap/p0-p4.md](docs/learnos-program/roadmap/p0-p4.md)
- [docs/learnos/demo-course/ai-intro/course-manifest.json](docs/learnos/demo-course/ai-intro/course-manifest.json)

## License And Acknowledgments

LearnOS is licensed under Apache-2.0. It reuses and adapts parts of the HanaAgent / OpenHanako local agent runtime; historical references live under `docs/learnos-program/legacy/hana-reference/` as migration and compatibility material.

Repository and release URLs may still use the legacy `openhanako` path during the migration period. Repository renaming is tracked separately.
