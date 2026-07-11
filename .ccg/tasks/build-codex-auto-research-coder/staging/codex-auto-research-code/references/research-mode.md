# Research Mode

Use this mode when no honest scalar metric captures the goal. Judge progress by an evidence vector rather than raw finding count.

## Freeze the research contract

Complete these fields in `CONTRACT.md` before iteration 1:

- goal and decision the research must support;
- deliverable and audience;
- subquestions, scope, exclusions, and relevant time window;
- evidence requirements, preferred source classes, and citation style;
- completion criteria and acceptable residual uncertainty;
- per-iteration and total budget;
- authorization boundaries for private data, connectors, downloads, and external actions.

Changing the core goal, private-data scope, or authorization boundary starts a new contract or requires the user’s decision.

## Build an evidence ledger

Have the orchestrator append verified evidence to `state/evidence.jsonl`. Use records shaped like:

```json
{"ts":"...","claim_id":"c-001","claim":"...","source":"https://...","source_title":"...","source_type":"primary|secondary|local","published_at":"...","accessed_at":"...","relation":"supports|contradicts|context","note":"short paraphrase","confidence":"high|medium|low"}
```

- Store short paraphrases, not copied articles or sensitive raw text.
- Keep exact quotations within source and copyright limits.
- Record publication and access dates when freshness matters.
- Preserve contradictions instead of forcing premature consensus.
- Use primary or authoritative sources for important technical, legal, medical, financial, product, or current claims whenever available.

## Run one research iteration

1. Select one unanswered subquestion or falsifiable hypothesis absent from `hypotheses_tried.json`.
2. Give a fresh worker a distinct source family or investigative angle plus a verifiable deliverable.
3. Require claim-level sources, uncertainty, contradictory evidence, and what was not found.
4. Independently open or inspect the important sources before accepting the worker’s claims.
5. Append only verified claims to the evidence ledger. Put leads, inaccessible sources, and weak claims in `backlog.jsonl`.
6. Update the progress vector:
   - subquestion coverage;
   - count of materially verified claims;
   - source quality and diversity;
   - contradictions resolved or clearly bounded;
   - uncertainty reduced.

Do not optimize for the number of findings. Ten duplicate summaries are not progress.

## Use adversarial parallel roles

When the question benefits from parallel work, assign non-overlapping roles such as:

- investigator — build the strongest evidence for a hypothesis;
- refuter — seek counterexamples, negative results, and missing assumptions;
- source auditor — verify provenance, dates, and whether citations support the claim;
- cross-domain scout — test a structurally different analogy or source family.

The orchestrator synthesizes after all roles return; workers do not vote on truth.

## Detect stalls and pivot

Increment `stale_count` when an iteration adds no verified evidence, repeats source families, fails citation checks, or leaves the same uncertainty unchanged.

- `stale_count >= 2`: ban the current direction family and change source type or hypothesis.
- `stale_count >= 4`: change decomposition, narrow the question, or run an explicit refutation iteration.
- `stale_count >= 6`: audit whether the question, evidence access, budget, or completion criteria are feasible. Revise only non-frozen method guidance within existing authority.
- Continued staleness or a required inaccessible source: set `needs_input` with an evidence-backed decision request.

Any accepted material evidence resets `stale_count`.

## Final research review

Require an independent synthesis review that checks:

- every major claim has a directly supporting source;
- current claims use current sources and dates are not conflated;
- primary evidence is distinguished from reporting and inference;
- contradictions and uncertainty remain visible;
- the answer does not exceed the evidence or the user’s requested scope;
- citations are usable and placed near the supported claims.

