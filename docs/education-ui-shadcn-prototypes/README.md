# HanaAgent Education UI Preview

This Vite/shadcn preview is a temporary review surface for reusing the original HanaAgent desktop web shell.

## Current Decision

- Reuse the original Electron-style layout: titlebar, session sidebar, main chat area, input area, and right workflow rail.
- Keep original HanaAgent themes and theme controls inside settings.
- Treat education-specific actions as workflow context and workflow nodes, not as separate main-page operations.

## UI Memo

The current card and module positions are not final. The workflow card, right rail, settings drawer, and visible module placement are only review placeholders for the current stage.

When student profile, learning path, assessment, resource pack, Bridge status, and other feature cards are implemented, revisit the full UI/UX layout together and adjust information architecture, density, priority, and placement.

## Preview

Run from this folder:

```bash
npm run dev -- --host 127.0.0.1 --port 4188
```
