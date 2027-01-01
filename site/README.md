# TaskFlow website

The front page of TaskFlow, with pricing, docs and contact. It is built with Next.js and Tailwind CSS and
exported as plain files, so it needs no server. Every demo runs in the browser with sample data.

```bash
npm install
npm run dev      # http://localhost:3400
npm test         # the simulation, queues, retries, workflows, plans and the countdown
npm run lint
npm run build    # writes plain HTML, CSS and JS to out/
```

## Website and dashboard

With `docker compose up -d --build` in the folder above, the website opens at http://localhost:3100 and the
real dashboard at http://localhost:3100/dashboard. nginx serves the website and passes `/dashboard` on
([`nginx.conf`](nginx.conf)).

"Try the demo" opens `/demo` instead: the dashboard with sample data, which needs no server.

## Launch page

There are no accounts yet, so "Sign in", "Start free" and the plan buttons open `/launch`, which counts down to
the date in `src/lib/launch.ts`. After that date it says "Launching soon" without a countdown.

Once accounts exist, put the addresses of the real pages into `src/lib/accounts.ts`, and every button follows.

## What is built and what is planned

The website shows where TaskFlow is going, so it is ahead of the product in this repository.

| On the website | Today |
| --- | --- |
| Queues with priorities, pausing a queue | Built |
| Retries with growing waits, no duplicate submissions | Built |
| Schedules with time zones | Built |
| Dead letters, replaying one job or all of them | Built |
| Recovery when a worker, coordinator or Redis stops | Built |
| Jobs delivered to your own app as signed requests | Built |
| Dashboard, tries and logs of every job, Prometheus metrics | Built |
| REST API, SDKs for TypeScript and Python | Built, not yet published on npm and PyPI |
| Running TaskFlow on your own servers | Built, with Docker Compose |
| Hosted TaskFlow with sign-up and plans | Planned |
| Workflows with steps and approvals | Planned |
| Limits for each customer, automatic scaling | Planned |
| Alerts in the team's chat | Planned |
| MCP server for Claude and other agents | Built, with seven tools |
| Single sign-on, roles, audit log | Planned |
| Own cloud account, own keys, regions, private network | Planned |
| A second PostgreSQL server that takes over | Planned |
| Support around the clock | Planned |

## Placeholders to replace before it goes online

- **Launch date** in `src/lib/launch.ts`.
- **Customers** in `src/components/customers.tsx`: the companies are made up.
- **Prices and amounts** in `src/components/pricing/plans.ts`.
- **People and companies** in the demos are made up too, and can stay.
- **Contact form**: see below.

## Contact form

The website can't store anything itself. Set the address that should receive the messages before you build:

```bash
NEXT_PUBLIC_CONTACT_URL=https://example.com/messages npm run build
```

Each message is sent there as `POST` with `{"name", "company", "email", "message"}` in JSON. The address has to
allow requests from the website's domain (CORS). Until it is set, the form says that nothing was sent.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/app/(site)/` | The pages with the menu and the footer. `page.tsx` is the order of the sections |
| `src/app/demo/` | The dashboard with sample data, full screen |
| `src/app/globals.css` | Colours, type and animations |
| `src/components/` | One file or folder per section. Shared parts are in `ui/` |
| `src/components/nav/menus.ts` | Everything in the menus |
| `src/components/docs/snippets.ts` | The code in the docs |
| `src/lib/sim.ts` | The simulation behind the dashboard and "Go ahead, break it" |
| `src/lib/rules.ts` | Rules copied from the product |
| `src/lib/samples.ts` | The code in "Live by tonight" |
| `src/lib/brands.ts` | Logos from Simple Icons (CC0) and Lobe Icons (MIT) |

`sim.ts` and `rules.ts` copy the real behaviour from [`docs/design.md`](../docs/design.md). If that changes,
change them too.

## Old styles in the dev server

If `npm run dev` keeps showing old styles after an edit, stop it, delete `.next/dev` and start it again.
The production build doesn't have this problem.
