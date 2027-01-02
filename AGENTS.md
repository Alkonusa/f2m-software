# AGENTS.md — F2M Schedule MOS & Project Cash Flow Management

## Output Style (Caveman Hybrid)

- **Mode `plan`:** Bahasa normal, jelas, lengkap; sertakan _trade-off_ dan _edge-case_.
- **Mode `build`:** Gaya caveman untuk balasan chat (`[file/aksi] -> [hasil]`), tanpa sapaan/penutup; pertahankan kode, path, command, angka, error, negasi, dan peringatan keamanan secara _verbatim_.
- **Dokumentasi (`.md`, README, API docs, komentar panjang):** Bahasa normal yang rapi; dilarang memakai gaya caveman.

## Stack & Non-Negotiables

- **Stack:** Next.js (App Router), TypeScript (`strict: true`), PostgreSQL, Prisma ORM v6 (`prisma/schema.prisma`), `zod`, `vitest`.
- **Keuangan:** WAJIB `decimal.js` untuk nominal, persentase, dan rekonsiliasi. DILARANG memakai `number`/`float` JS untuk kalkulasi uang.
- **Tanggal & Periode:** WAJIB `date-fns` dan pasangan integer `periodYear` + `periodMonth` (`1`–`12`). DILARANG mencocokkan kolom laporan dengan nama bulan string.
- **Bahasa UI & Laporan:** Bahasa Indonesia baku untuk label UI, validasi pengguna, dan kolom/sheet Excel.

## Architecture & Boundaries

- **Hemat Request:** Jangan scan seluruh repo; baca hanya file/doc yang disebut di prompt atau benar-benar terdampak langsung oleh tugas.

## Architecture & Boundaries

- `src/core/engine/`: TypeScript murni (DILARANG mengimpor `react`, `next`, atau `@prisma/client`).
- `src/server/`: Prisma `db.ts`, auth, RBAC, mutasi transaksional, audit logger (`ActivityLog`).
- `src/app/`: Halaman & komponen UI App Router.
- **Schema & Engine:** Jangan ubah `prisma/schema.prisma` secara sepihak

## Core Domain Rules (Current)

- **Cash Out & MOS:** `mosTargetDate` hanya penanda material (tanpa lead-time mundur / 5 milestone). Satu-satunya sumber Cash Out adalah `PoPaymentTerm` (1–20 termin per PO); rekonsiliasi zero-tolerance `CQ = 0` (selisih pembulatan diserap ke termin terakhir).
- **Multi-PO / Budget:** `pbBudgetValue` dihitung sekali per `MaterialBudgetItem`; PO Master tertaut 1:1 ke item PO F2M dan mengunci field master setelah tertaut.
- **Cash In & Snapshot:** Dihitung dari delta progres kumulatif kontrak/addendum dengan potongan proporsional DP & Retensi (realisasi tanpa DP awal ganda). Periode yang sudah di-Snapshot terkunci (`409`).
- **FPB & Logistik:** FPB berbasis volume/qty (tanpa harga); approval berjenjang sesuai jenis/pool. Nomor formulir manual wajib & unik per proyek (`formNumber`). TTM & FPMP mengacu stok gudang proyek (`FOR UPDATE`, stok tidak boleh minus).
- **RBAC, Error & Audit:** Tegakkan otorisasi & field guard di API/Server Action (`403`). Semua route pakai `toErrorResponse(...)`; Prisma `P2002/P2003 -> 409`, `P2025 -> 404`, validasi -> `422`. Catat `CREATE/UPDATE/DELETE` ke `ActivityLog` dalam transaksi yang sama.
- **UI & Feedback:** `Button` default `type="button"`; guard anti klik ganda + `finally`; toast global (`useToast()`) & `Alert` error di modal; API klien via `apiRequest()`.

## Verification Commands

- `npx tsc --noEmit`
- `npx vitest run` (atau `npx vitest run src/components` untuk jsdom)
- `npx next build`

## Docs Index (Progressive Disclosure)

- Cash Flow, Termin & Grafik: `docs/PO_PAYMENT_TERMS.md`, `docs/PROJECT_CASH_FLOW_CHART.md`, `docs/PORTFOLIO_CASH_FLOW.md`
- Billing & Finance: `docs/BILLING_CASH_IN_TAB.md`, `docs/FINANCE_SEMUA_PO.md`
- Estimasi & Master Data: `docs/ESTIMASI_BUDGET.md`, `docs/MASTER_DATA.md`
- FPB, Purchasing & Lapangan: `docs/OPERASIONAL_KANTOR.md`, `docs/FPB_ADDENDUM_OVERBUDGET.md`, `docs/PURCHASING_PO_MODULE.md`, `docs/LOGISTIK_LAPANGAN.md`
- Cetak & Deployment: `docs/PRINT_DOKUMEN.md`, `docs/DEPLOYMENT.md`, `docs/TESTING_BUTTONS_UI.md`, `docs/AUDIT_ERROR_FEEDBACK.md`

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
