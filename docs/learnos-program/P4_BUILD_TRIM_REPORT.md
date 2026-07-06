# P4 Build Trim Report

Date: 2026-07-06

Scope: research only. No source, route, Vite, or electron-builder configuration was changed for this report.

## Summary

Legacy social surfaces are present in both server/runtime code and renderer assets, but the realistic build-time saving is modest unless the `HanaEngine` constructor is first decoupled from `ChannelManager` and `BridgeSessionManager`.

The largest directly removable legacy item is not TypeScript code. It is the character-card image set copied into packaged runtime assets. Source measurements in the current tree show:

| Area | Source paths | Approx. size |
| --- | --- | ---: |
| Bridge runtime | `lib/bridge`, `core/bridge-session-manager.ts`, `server/routes/bridge.ts` | 356.5 KB |
| Channels runtime | `core/channel-manager.ts`, `hub/channel-router.ts`, `lib/channels`, `server/routes/channels.ts` | 125.5 KB |
| DM runtime | `hub/dm-router.ts`, `lib/tools/dm-tool.ts`, `server/routes/dm.ts` | 23.4 KB |
| Diary runtime | `lib/diary`, `server/routes/diary.ts` | 28.5 KB |
| Character-card service | `lib/character-cards`, `server/routes/character-cards.ts` | 41.1 KB |
| Renderer legacy UI | `desktop/src/react/components/channels`, `desktop/src/react/settings/tabs/bridge`, `desktop/src/react/stores/bridge-slice.ts` | 93.0 KB |
| Character-card images | `desktop/src/assets/character-cards` | 2,259.6 KB |

Current `desktop/dist-renderer` is about 87,789.7 KB in this workspace. The measured legacy social code is therefore a small fraction of the renderer/server artifact by raw source size, while the character-card images are the only multi-MB candidate visible without deeper bundling changes.

## Current Build Behavior

`package.json` electron-builder `files` includes the Electron bundles, renderer output, selected `desktop/src` assets, root `package.json`, and `node_modules/ws`. Server runtime is added through `extraResources` from `dist-server/${os}-${arch}/`.

`scripts/build-server.mjs` builds `server/index.ts` with `vite.config.server.js`, copies the resulting single-file bundle into `dist-server/.../bundle/index.js`, installs external dependencies, and copies runtime assets.

`vite.config.server.js` sets `inlineDynamicImports: true`, so server source code is intentionally merged into one bundle. Fine-grained route or module removal therefore depends on Rollup reachability from `server/index.ts`, not on simple file exclusion.

`scripts/build-server-runtime-assets.mjs` copies:

- `desktop/src/assets/character-cards/`
- `desktop/src/assets/cover-gallery/`
- selected top-level character images
- a trimmed subset of `desktop/dist-renderer`

This means character-card source assets are present in packaged server resources even if renderer hashed assets are partially trimmed for mobile.

## Coupling Findings

`core/engine.ts` constructs legacy managers unconditionally:

- `this.channelsDir = path.join(hanakoHome, "channels")` and `fs.mkdirSync(this.channelsDir, { recursive: true })`
- `this._channels = new ChannelManager(...)`
- `this._bridge = new BridgeSessionManager(...)`

Those instances are passed through `AgentManager`, `SessionCoordinator`, slash command handling, hub callbacks, tool availability, bridge context injection, and maintenance paths. Public facade methods also delegate directly to `_channels` and `_bridge`.

Because of this constructor-level coupling, build-time removal of bridge/channels is high risk today. Removing imports or excluding files would require replacing constructor-time dependencies with optional providers or null-object implementations before tree-shaking can safely eliminate those modules.

Diary is less coupled. `writeDiary()` dynamically imports `../lib/diary/diary-writer.ts`, and the route is isolated under `server/routes/diary.ts`. It is a better candidate for route-registration gating or future build-time exclusion.

Character cards are also relatively isolated at route/service level, but their assets are copied explicitly by runtime asset configuration, so actual size savings require changing asset copy policy in addition to route gating.

## Realistic Savings Estimate

Low-risk future trimming, without engine decoupling:

- Disable or skip registration for diary, character-cards, DM, bridge, and channels routes at runtime: near-zero packaged size saving, but reduces exposed surface.
- Stop copying `desktop/src/assets/character-cards`: about 2.2 MB raw saving, if no remaining UI/server path requires those images.
- Remove renderer-only legacy channel/bridge UI from reachable imports: likely under 100 KB raw source, final minified saving depends on current route reachability.

Build-time trimming after decoupling:

- Bridge/channels/DM runtime source: roughly 0.5 MB raw TypeScript before minification/bundling.
- Diary and character-card service code: roughly 70 KB raw TypeScript.
- Character-card images: about 2.2 MB raw assets.

Expected practical packaged saving: about 2.5-3.5 MB from the measured legacy set, excluding any transitive npm dependencies. The current large package drivers are renderer media/assets and external native/runtime dependencies, so legacy social trimming will not materially change package size unless it also removes transitive dependencies or larger copied media.

## Future Cut Path

1. Add product-profile route gating for diary, bridge, channels, DM, and character-cards.
2. Introduce optional manager interfaces or null-object managers for channels and bridge.
3. Move `ChannelManager` and `BridgeSessionManager` construction behind a factory that checks the active product profile before importing/instantiating.
4. Split bridge/channel slash commands and tool availability so the education profile does not import those modules.
5. Update `server/index.ts` route registration to use lazy imports for legacy routes.
6. Update runtime asset copy policy so `character-cards` is copied only when the legacy character-card surface is enabled.
7. Only after those steps, add build-time flags or profile-specific Vite entry points and verify electron-builder packages still boot.

## Effort Estimate

| Work item | Estimate |
| --- | ---: |
| Runtime route gating only | 0.5-1 day |
| Character-card asset copy gating | 0.5 day |
| Diary build-time exclusion | 0.5-1 day |
| Bridge/channel manager null-object interfaces | 2-3 days |
| Lazy imports and profile-specific server entry/build validation | 1-2 days |
| Regression matrix, smoke packaging, and installer checks | 1-2 days |

Total for safe build-time trimming: 5-8 engineering days. The likely size recovery is small enough that runtime hiding should remain the preferred P4 path unless package-size constraints become a release blocker.

## Risks

- Bridge and channel code is intertwined with session execution, slash commands, hub callbacks, and fresh compaction maintenance.
- `inlineDynamicImports` intentionally avoids chunk-splitting because prior server circular dependencies caused TDZ failures; build-time slicing must not reintroduce those failures.
- Removing character-card assets may break preview/export paths if any hidden compatibility UI still expects them.
- Any route or auth-adjacent change must avoid `server/http/**` and existing authentication logic.

