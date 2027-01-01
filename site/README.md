# TaskFlow landing page

One static page: Next.js, Tailwind CSS, no server. Every demo on it runs in the browser with sample data.

```bash
npm install
npm run dev      # http://localhost:3400
npm test         # the simulation, the retry and priority rules, schedules, signatures
npm run lint
npm run build    # writes plain HTML, CSS and JS to out/
```

## Early access form

The page can't store anything itself. Set the address that should receive sign-ups before you build:

```bash
NEXT_PUBLIC_EARLY_ACCESS_URL=https://example.com/signups npm run build
```

Each sign-up is sent there as `POST` with `{"email": "…"}`. The address has to allow requests from the
page's domain (CORS). Without it, the form tells visitors that their email wasn't saved.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/app/page.tsx` | The order of the sections |
| `src/app/globals.css` | Colours, type and animations |
| `src/components/` | One file or folder per section; shared parts are in `ui/` |
| `src/lib/sim.ts` | The simulation behind the dashboard and "Go ahead, break it" |
| `src/lib/rules.ts`, `schedule.ts`, `signature.ts` | The rules behind the feature cards |
| `src/lib/scenarios.ts` | Sample jobs for each use case |
| `src/lib/samples.ts` | The code samples in the language picker |
| `src/lib/links.ts` | Every outside link |

## Keep in step with the product

- `sim.ts` and `rules.ts` copy the real behaviour from [`docs/design.md`](../docs/design.md). If that
  changes, change them too.
- The code samples use the real API. Run them again when the API or an SDK changes.
- The numbers come from [`docs/benchmarks.md`](../docs/benchmarks.md).
- The MCP server doesn't exist yet and is marked "Coming soon" in the section, the menu, the footer and the
  bar at the top.

## Old styles in the dev server

If `npm run dev` keeps showing old styles after an edit, stop it, delete `.next/dev` and start it again.
The production build doesn't have this problem.
