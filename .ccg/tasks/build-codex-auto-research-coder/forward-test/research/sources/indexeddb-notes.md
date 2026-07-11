# IndexedDB adapter notes

Internal architecture note, updated 2026-06-18.

- Uses the browser runtime already present in Electron and needs no native addon.
- Supports asynchronous transactions, but the current wrapper does not expose cross-store rollback cleanly.
- A local prototype imported 100,000 small records in 3.1 seconds on the reference laptop.
- The prototype did not test storage-pressure eviction or schema downgrade behavior.

