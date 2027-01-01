# Monochrome Goods: a TaskFlow example app

A tiny shop that uses TaskFlow the way a real company would. TaskFlow itself is unchanged;
the shop plugs in from the outside using all three integration styles:

| Shop feature | TaskFlow feature | Code |
|---|---|---|
| Sign up → welcome email | **Python worker mode** on the shop's own worker; idempotency key `welcome:<email>` | `src/app/api/signup/route.ts`, `worker/shop_tasks.py` |
| Buy → invoice | **HTTP target mode**: TaskFlow POSTs the job back into the shop | `src/app/api/checkout/route.ts`, `src/app/api/jobs/invoice/route.ts` |
| Order → "invoiced" | **Signed result callback** | `src/app/api/taskflow/callback/route.ts` |
| Nightly sales report | **Cron**, registered at startup | `src/instrumentation.ts` |
| "Echo Headphones" | **Retries**: invoice endpoint returns 503 twice, then 200 | `src/app/api/jobs/invoice/route.ts` |

Everything TaskFlow-specific is ~6 small pieces: the SDK (`@taskflow/client`), one client file
(`src/lib/taskflow.ts`), two routes that submit jobs, two routes that **verify the signature**
and receive calls from TaskFlow, a startup hook, and one Python worker file.

## Run it
```bash
# from the repo root
docker compose --profile example up -d --build --scale worker=2
open http://localhost:3200               # the shop
open http://localhost:3100/dashboard     # the TaskFlow dashboard
./scripts/e2e_shop.sh                    # automated end-to-end check
```

The shop's worker runs with `WORKER_HTTP_TARGETS=false` (a **worker role**): it runs only the
shop's Python jobs and leaves HTTP-target jobs (invoices) to the core workers.

Data is kept in memory (it's a demo). Note that order numbers restart at `ORD-0001` on restart,
which is why idempotency keys use a per-order UUID instead (see ISSUE-023).
