# TaskFlow dashboard

Next.js 16 (App Router, Cache Components) · TanStack Query (2 s polling) · Tailwind v4 · Recharts · Lucide icons.
Monochrome by design: state is shown by icon, fill and weight, never by hue. Light and dark themes.

Pages: Overview · Jobs (+ job detail with attempt timeline and logs) · Queues (pause/resume) · Workers · Schedules (cron preview) · Dead letter (bulk replay) · HTTP targets.

Everything is under `/dashboard`, because the [website](../site) is the front page at `/` (`src/lib/base-path.ts`).

**Security:** the browser only calls `/dashboard/api/tf/*`, a server-side route handler that adds the TaskFlow API key from server env vars. The key never reaches the client bundle. Set `DASHBOARD_READ_ONLY=true` for a public demo (only GETs are proxied).

```bash
npm ci && TASKFLOW_API_URL=http://localhost:8080 TASKFLOW_API_KEY=dev-secret-key npx next dev -p 3101
# -> http://localhost:3101/dashboard, or with docker compose up -d: http://localhost:3100/dashboard
```
