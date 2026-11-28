# Performance baseline

The SQLite benchmark ran on the Windows development host before the code changes. It loaded the actual TypeScript database initializer through the TypeScript transpiler and used a Node `node:sqlite` adapter with a disposable file. After initial setup and 20 warm-up reopen cycles, it timed 200 sequential cycles from opening a connection through initialization and closing it. The operating system's file cache was warm.

| Metric | Baseline |
| --- | ---: |
| SQLite reopen, p50 | 4.001 ms |
| SQLite reopen, p95 | 5.474 ms |
| Explicit transactions per reopen | 1 |
| Seed write statements per reopen | 3 |
| Read calls per reopen | 1 |
| PRAGMA batch calls per reopen | 1 |

Code inspection found that Vault list and search requested 11 columns per record, including the payload reference and duplicate-detection fingerprint. My Cards recalculated link candidates and the saved QR payload on every render of its sharing controls. Native Scan called a camera availability method implemented by the web camera manager, then caught the native rejection.

Mobile cold start, resume, JS/UI frame rates, peak memory, camera-ready latency, gallery decoding latency, QR render latency, sustained battery draw, and large-list query latency were **NOT MEASURED**. The SQLite reopen sample measures host database work only.
