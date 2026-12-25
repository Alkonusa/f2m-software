## 1️⃣ Foundation – Make the database fast

### 1.1. Add the missing composite indexes

Open **`prisma/schema.prisma`** and, after each model definition (just before its `@@map` line), add the suggested indexes.

```prisma
model PoPaymentTerm {
  // … existing fields …
  @@index([status, plannedDate])   // common filter: “overdue terms before date X”
}

model MaterialBudgetItem {
  // … existing fields …
  @@index([projectId])            // fast lookup per project
}

model Notification {
  // … existing fields …
  @@index([projectId, createdAt]) // timeline queries per project
}

model PurchaseOrderLine {
  // … existing fields …
  @@index([purchaseOrderId, sortOrder]) // common “get lines for PO” pattern
}

model ActivityLog {
  // … existing fields …
  @@index([entityName, entityId, createdAt]) // audit + time‑range queries
}

model ProjectStock {
  // … existing fields …
  @@index([projectId, uom])          // filter stock per project + unit
}

model EstimationBudgetHeader {
  // … existing fields …
  @@index([projectId])               // separate index for project‑only scans
}
```

#### Run the migration

```bash
npx prisma migrate add add_indexes
npx prisma migrate deploy
```

### 1.2. Create a reusable batch‑loader helper

File: **`src/server/services/batchLoad.ts`**

```ts
import { PrismaClient } from "@prisma/client";

const db = globalThis.__f2mPrisma as PrismaClient; // the singleton from db.ts

/**
 * Load many rows of a model by IDs and return a Map for O(1) look‑ups.
 *
 * @param model  The Prisma model (e.g. { new(): Project })
 * @param ids    Array of IDs to fetch
 * @returns      Map where key = id, value = model instance
 */
export async function loadManyByIds<Model extends { id: string | number }>(
  model: { new (): Model },
  ids: (string | number)[],
): Promise<Map<string | number, Model>> {
  const rows = await db[model.name].findMany({
    where: { id: { in: ids } },
    select: { id: true /* add any fields you really need */ },
  });
  const map = new Map<string | number, Model>();
  for (const row of rows) {
    map.set(row.id, row as Model);
  }
  return map;
}
```

**Why?**

- Replace per‑item `await db.x.findUnique(...)` with a single batch fetch.
- The helper works for any Prisma model, so the same code can be reused across many services.

### 1.3. Guard against future N+1 queries

Add a lint rule (ESLint + custom rule) that warns whenever a `for`, `map`, or `forEach` contains an `await db.x.find…` inside the loop.

Example rule (`eslint-plugin-prisma-n1`):

```js
module.exports.rules["no-n1-loop"] = {
  meta: { type: "suggestion" },
  create(context) {
    return {
      ForOfStatement(node) {
        if (
          node.test?.type === "AwaitExpression" &&
          node.test?.argument?.callee?.name?.startsWith("db.")
        ) {
          context.report({
            node,
            message: "Avoid N+1 query inside loop – use loadManyByIds + Map",
          });
        }
      },
      // similar for map/forEach
    };
  },
};
```

Run `npm run lint` in CI; any new N+1 will break the build.

---

## 2️⃣ Core Refactor – Apply the helper to the “worst” services

### 2.1. Target services (most frequent N+1 patterns)

| Service                    | Typical N+1 pattern                                                                   | Refactor steps                                                                                                                                                                                       |
| :------------------------- | :------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activityService.ts`       | `for (item of items) await db.project.findUnique(...)`                                | 1. Collect all `item.projectId` → `ids` array <br>2. `const projects = await loadManyByIds(Project, ids)` <br>3. Build `Map(id → project)` and use it inside the loop (no extra `await`).            |
| `paymentTermService.ts`    | `for (term of terms) await tx.poPaymentTerm.update/create/deleteMany(...)`            | 1. Gather all `term.id` (or whole term objects). <br>2. If you need to update many rows, call `tx.poPaymentTerm.updateMany({ where: { id: { in: ids } }, data: … })` inside a single `$transaction`. |
| `procurementService.ts`    | Loop that deletes/updates many PO terms per iteration                                 | Same as above – batch `deleteMany` / `update` / `create` with `in: [...]`.                                                                                                                           |
| `cashFlowService.ts`       | Inner loop `await db.monthlyProgressPlan.findMany(...)` per cash‑flow item            | Prefetch all plans for the contract/project first → `Map(contractId → [plans])` and use that map.                                                                                                    |
| `budgetFpbService.ts`      | `for (row of rows) await tx.project.findUnique(...); await tx.budgetFpb.create(...);` | Move the `findUnique` outside the loop (if possible) or batch with `in: [...]`. Use `createMany` when inserting many rows.                                                                           |
| `fieldLogisticsService.ts` | Lots of `upsert` / `findFirst` per material item                                      | Collect IDs → `loadManyByIds` → `Map` → perform batch `upsert` or `updateMany`.                                                                                                                      |
| `purchasingPoService.ts`   | `for (poId of poIds) await db.purchaseOrder.findUnique(...);`                         | Same pattern: batch `findMany` with `in: [...]`, then work with the map.                                                                                                                             |

### 2.2. General refactor checklist (apply to every service)

1. Identify loops that contain an `await db.x.find…` (or `count`, `update`, `create`, `deleteMany`).
2. Collect all IDs needed before the loop (usually via a `findMany` with `where: { id: { in: ids } }`).
3. Replace the per‑item `await` with a `Map` (id → object) built from the batch fetch.
4. If you need to write back, replace individual `update`/`create`/`deleteMany` with batch Prisma operations (`updateMany`, `createMany`, `deleteMany`, `upsert` with unique constraints).
5. Wrap the whole thing in `$transaction` when multiple tables are touched, to keep the operation atomic and avoid race conditions.
6. Add `select` to the `findMany` so you only pull the columns you really need (e.g., `select: { id: true, name: true }`).

---

## 3️⃣ Branch‑by‑Branch Rewrite

After the foundation and core helper are in place, each service can be updated safely. Below is the recommended order (most impact → least):

| Order | Service                                                                                                                                                         | Reason to do first                                                       |
| :---- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------- |
| 1     | `activityService.ts`                                                                                                                                            | Simple loop, few DB tables, high visibility (audit logs).                |
| 2     | `paymentTermService.ts`                                                                                                                                         | Heavy write‑heavy operations; batching here reduces many DB round‑trips. |
| 3     | `procurementService.ts`                                                                                                                                         | Similar to payment term, but with fewer moving parts.                    |
| 4     | `cashFlowService.ts`                                                                                                                                            | Large data volumes; fixing here improves overall response time.          |
| 5     | `budgetFpbService.ts`                                                                                                                                           | Many create/update calls; batching yields big gains.                     |
| 6     | `fieldLogisticsService.ts`                                                                                                                                      | Complex nested loops; using the helper makes the code cleaner.           |
| 7     | `purchasingPoService.ts`                                                                                                                                        | PO handling is central; fixing here prevents N+1 in many other places.   |
| 7+    | Remaining services (`materialRequestService.ts`, `masterDataService.ts`, `userService.ts`, `estimationService.ts`, `projectService.ts`, `billingService.ts`, …) | Apply the same pattern: batch‑load → `Map` → batch‑write.                |

### 3.1. Per‑branch checklist

1. Read the service → locate every `for … of`, `map`, or `forEach` that contains an `await db.x.find…` (or similar).
2. Collect all IDs needed inside the loop.
3. Add a call to `loadManyByIds` (or a similar helper) outside the loop to fetch all rows at once.
4. Replace the per‑item `await` with a lookup from the map (`const obj = map.get(id)`).
5. If you need to write, replace individual `update`/`create`/`deleteMany` with batch Prisma calls (`updateMany`, `createMany`, `deleteMany`, `upsert`).
6. Wrap the batch in a `$transaction` if multiple tables are affected.
7. Run unit tests (or add a quick integration test) to verify behavior is unchanged.
8. Run a performance test (e.g., with `autocannon` or a custom script) on a realistic data set (10k+ rows) to confirm latency drop.

---

## 4️⃣ Verification & Ongoing Guard

1. Run the full test suite (`npm test` / `npx vitest run`).
2. Benchmark key endpoints (e.g., “Get Cash Flow Summary”, “List PO Items”, “Create Budget”) before and after each batch of changes. Aim for ≥30 % reduction in average response time when data size grows 10×.
3. **CI guard:** keep the ESLint rule (`no-n1-loop`) active; any new N+1 will cause the build to fail.
4. **Monitoring:** add a simple log line (or use existing logging) that prints the number of DB queries executed for a request. A sudden increase after a deploy signals a regression.
5. **Documentation:** update each service’s JSDoc with a short note: _“Uses batch loading via loadManyByIds – no N+1”_.

---

## 5️⃣ Timeline (high‑level)

| Week   | Focus                                                                                                                                        |
| :----- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| Week 1 | Add missing indexes, create `batchLoad.ts`, add lint guard, run migration.                                                                   |
| Week 2 | Refactor `activityService.ts` and `paymentTermService.ts` (core helper in place).                                                            |
| Week 3 | Refactor `procurementService.ts`, `cashFlowService.ts`, `budgetFpbService.ts`.                                                               |
| Week 4 | Refactor remaining services (`fieldLogistics`, `purchasingPo`, `materialRequest`, `masterData`, `user`, `estimation`, `project`, `billing`). |
| Week 5 | Full test run, performance benchmark, CI guard verification, documentation update.                                                           |
| Week 6 | Buffer for unexpected bugs, final code‑review, hand‑off.                                                                                     |

---

## 6️⃣ Quick “What‑If” Scenarios

| Situation                                     | Action                                                                                                            |
| :-------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| New table is added                            | Add the same pattern: batch‑load → map → batch‑write, and add any needed index.                                   |
| A service already uses `loadManyByIds`        | Skip that service; focus on the next one that still has N+1.                                                      |
| Performance still slow after all N+1 are gone | Verify that the missing indexes are present; check for full‑table scans (`EXPLAIN ANALYZE` in Postgres).          |
| Team wants to add more N+1 later              | The lint rule will catch it early; remind developers to use the helper whenever they write a loop with a DB call. |

---

## TL;DR

1. Add the missing composite indexes (foundation).
2. Create a reusable `loadManyByIds` helper (core utility).
3. Apply the helper + batch Prisma operations to every service that currently has N+1 loops, starting with the most critical ones.
4. Validate with tests, benchmarks, and CI checks and keep the lint rule active.

Follow the order above, and the system will stay fast even as the data grows. Good luck!
