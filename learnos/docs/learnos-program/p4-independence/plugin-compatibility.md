# Plugin Compatibility Plan

LearnOS should support the original Hana plugin protocol.

Compatibility is not a concession; it is how LearnOS avoids breaking existing
extensions while changing product identity.

## Compatibility Commitment

Keep these working during P4-core:

- old plugin manifests
- old plugin ids, including `education-core`
- old plugin runtime package names during a transition window
- old route registrations where possible
- old activation events and tool declarations
- old docs terminology as legacy documentation

## New Public Direction

Introduce LearnOS naming on top:

- LearnOS Plugin API
- LearnOS plugin manifest terminology
- `learnos-core` as the new teaching-core identity
- `learnos` CLI commands for plugin development

## Recommended Runtime Strategy

Add a normalization layer:

1. Read plugin manifest.
2. Normalize legacy Hana fields into LearnOS internal fields.
3. Preserve the original id and metadata for compatibility.
4. Warn only when a field is deprecated and a clear replacement exists.
5. Keep old behavior covered by tests.

## Compatibility Test Cases

Add tests for:

- a legacy Hana plugin manifest loads successfully
- `education-core` id resolves to the LearnOS teaching core
- `learnos-core` alias resolves to the same implementation
- old tool declarations still register
- old routes remain reachable or redirect to new routes
- old plugin docs examples still map to working commands

## Compatibility Boundary

Old plugins should be compatible with LearnOS, but old plugin naming should not
define the product.

The product identity is LearnOS. Hana compatibility is a bridge.

