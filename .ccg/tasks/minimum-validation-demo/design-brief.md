# LearnOS Teaching Workspace — Design Brief

From: Claude (strategist / creative director / frontend designer)
To: Sol (Codex, project lead — owns execution planning, implementation, testing, acceptance)

This document states intent — what the product must feel like and why. How to build, sequence, test, and accept it is yours to plan. Where this brief and your engineering judgment conflict on mechanics, your judgment wins; where they conflict on experience intent, raise it before deviating.

## North star

**"Evidence you can touch."** A learner hands the system real study material and a real question. The system answers only from the selected material, shows its evidence as something clickable that lands on the exact source passage, and refuses honestly when it has no grounds. That single trust chain — import → select → ask → grounded answer → verifiable citation — is the entire product at this stage. Nothing else earns screen space.

## Experience pillars

1. **Honesty is the aesthetic.** The UI never claims what the system didn't do. Failure is a designed state, not an afterthought: preserve the user's input and attachments, name the cause in plain Chinese, offer exactly one next action. Never create an optimistic message for a send that didn't happen. A well-designed refusal builds more trust than a lucky answer.

2. **Evidence within reach.** Every answer carries citation chips; tapping one anchors the reader on the hit passage. At every step the user can see *which* material is in play: imported count, selected count, ready state. If the chain breaks anywhere (no model, no session, no retrieval hits, bus down), the break is visible at the exact link where it happened.

3. **Calm, Chinese-first voice.** All user-visible copy is natural Chinese; technical terms stay only where users benefit. Internal jargon never leaks: Grounding → 教学依据, sources → 学习材料, no "chunk", no "Socratic" in the UI. No emoji as information carriers. No capability claims we haven't shipped (no "实时" unless it is actually real-time).

4. **Quiet surface, truthful emphasis.** No decorative glare, gradients, or motion that implies magic. The visual-emphasis budget is spent on state truth: ready/pending/error, selection, locked/unlocked chat gate.

## Frontend standards (hold the line on these)

- Every fail-closed branch has a distinct Chinese message: cause + next step. Generic "出错了" is a defect.
- Only `ready` sources are selectable; selection survives reload; deleted/expired selections are cleaned, silently and correctly.
- Chinese aria labels on all interactive elements of the learn loop; keyboard reachable.
- Narrow viewport must keep the full trust chain usable — materials, chat, reader.
- Known visual debt (next stage, not now): Noteboard emoji, residual English internal terms, decorative glare. Clear them under the terminology map above.

## Strategic arc (outcomes, not steps — sequencing is yours)

1. **Prove the trust chain** in a real UI with honest gates. (Your Stage 1 gate-recovery run is part of this.)
2. **Real grounded answer + touchable citation + honest-failure evidence.** Blocked on a user decision: which real model/provider configures the isolated acceptance environment. Do not fake it; do not start it before the user decides.
3. **Internal-test form**: post-turn learner profile / path / assessment refresh made visible; visual debt cleared per this brief.
4. **Releasable form**: first-run experience, provider health checks, full GUI smoke, data migration.

## Addendum (2026-07-10) — intent for the two Critical gaps found in S2A preflight

**Citation anchoring.** A citation chip is a pointer to a specific evidence span, not a link to a document. Clicking it must land the reader on the exact chunk that grounded the answer — which means `chunkId`/`anchor` must travel the whole chain (turn response → message state → chip → reader) instead of the reader re-searching from `sourceId` alone. The hit span gets a visible highlight. Re-search is acceptable only as a fallback for stale anchors, and then it must say so honestly in Chinese (e.g., 已定位到相近段落) — never silently present an approximate landing as exact. This is the load-bearing wall of "evidence you can touch"; wrong-chunk landing remains Critical.

**Narrow screens.** The trust chain must degrade by reflow, not by clipping: below the width where three columns fit, materials / chat / reader become sequentially navigable single-column views with an obvious way back. No interactive element may be clipped out of reach. Keyboard reachability and Chinese aria labels apply at every width.

## One design requirement on acceptance

Whatever acceptance protocol you design, its evidence must include **both** the golden path and the fail-closed path. This product's core value is honest refusal; a happy-path-only demo is structurally unable to show what we're selling. The user reviews visually in Codex Desktop — give them both to look at.
