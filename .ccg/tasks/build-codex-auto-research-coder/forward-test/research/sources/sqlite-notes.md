# SQLite adapter notes

Internal architecture note, updated 2026-06-15.

- Supports multi-statement transactions and durable local files.
- Requires a native module in the current Electron packaging pipeline.
- A local prototype imported 100,000 small records in 2.4 seconds on the reference laptop.
- The prototype did not test concurrent renderer writes or upgrade rollback.

