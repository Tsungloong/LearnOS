# LearnOS Program Folder

This folder is the control room for the promoted LearnOS root.

It links the current source code, the existing education implementation, the P0
and P1 plans, and the P4 independence strategy into one operational view.

## Purpose

The goal is to separate LearnOS from the old Hana plus education-plugin shape
without breaking the existing runnable system.

This folder distinguishes four things:

- **Current fact:** what exists in the copied source today.
- **Legacy boundary:** which Hana, MyTeacher, OpenHanako, and education-plugin
  names remain only for compatibility.
- **Migration plan:** what must change for LearnOS to become an independent
  product.
- **Verification gate:** how to prove each phase still builds, tests, and runs.

## Recommended Reading Order

1. `HISTORY_AND_MODULE_GOVERNANCE.md`
2. `architecture/source-map.md`
3. `architecture/dependency-map.md`
4. `roadmap/p0-p4.md`
5. `p4-independence/p4-core-plan.md`
6. `p4-independence/p4-root-promotion-report.md`
7. `p4-independence/plugin-compatibility.md`
8. `legacy/hana-myteacher-cutover.md`
9. `checklists/non-destructive-cutout.md`

## Key Decision

LearnOS should not remain "HanaAgent with an education plugin."

The existing `plugins/education-core` code should become the LearnOS teaching
core over time. The old plugin id and Hana plugin protocol should remain
supported as a compatibility surface, not as the product identity.
