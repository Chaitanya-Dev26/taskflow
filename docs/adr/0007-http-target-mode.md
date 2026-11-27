# 0007. HTTP target mode with HMAC-signed requests

**Status:** Accepted

## Context
Python worker mode only helps teams that write Python. Most companies have job logic in their main
application (Node, Java, Go, PHP, Ruby, .NET) or in serverless functions, and would have to
rewrite it to use TaskFlow.

## Decision
A job can be delivered to an **HTTP endpoint in the customer's app** instead of a Python handler,
either by registering a job type (`PUT /v1/targets/:job_type`) or with `target_url` on a single
job. The built-in dispatcher POSTs `{job_id, type, queue, attempt, max_attempts, payload}` with
the job's timeout:
- `2xx` → success; the response body becomes the job's result
- `429`, `5xx`, timeout, connection error → retry with backoff, then dead-letter
- any other `4xx` → permanent failure

Requests are signed: `X-TaskFlow-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "t.body")>`.
Registered targets get their own secret (shown once, rotatable); ad-hoc targets and result
callbacks use the global signing secret. Both SDKs ship a `verifySignature` / `verify_signature`
helper that rejects signatures older than 300 s, and a shared test vector keeps Node and Python in
agreement.

## Consequences
- TaskFlow works with any stack, while keeping retries, timeouts, the dead-letter queue and the
  dashboard.
- Outbound requests to customer-supplied URLs create an SSRF risk. Private, loopback, link-local
  (including cloud metadata), CGNAT, multicast and reserved addresses are blocked unless
  `ALLOW_PRIVATE_TARGETS=true`, and redirects are not followed. A DNS-rebinding window remains
  (documented in [design.md](../design.md)).
- Customer endpoints must be idempotent on `job_id` ([0006](0006-at-least-once-with-idempotency.md)).

## Alternatives considered
- **Native workers in every language:** large ongoing effort per language.
- **Customers pull jobs over HTTP (long-polling API):** works behind firewalls, but every client
  would reimplement claiming, heartbeats and timeouts.
- **mTLS instead of HMAC:** stronger, but much harder for customers to set up, especially on
  serverless platforms.
