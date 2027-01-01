import { CodeBlock } from "@/components/docs/code-block";
import { DocsNav, DocsPicker, type Chapter } from "@/components/docs/docs-nav";
import { Facts, Name, Topic } from "@/components/docs/parts";
import * as code from "@/components/docs/snippets";
import { Crosses, Frame, PageTop } from "@/components/ui/layout";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Docs",
  description: "Send your first job, run it, and see what happens when something fails.",
};

const CHAPTERS: Chapter[] = [
  {
    title: "Start here",
    topics: [
      { id: "quick-start", name: "Quick start" },
      { id: "workers", name: "Workers" },
    ],
  },
  {
    title: "Jobs",
    topics: [
      { id: "queues", name: "Queues" },
      { id: "retries", name: "Retries" },
      { id: "schedules", name: "Schedules" },
      { id: "replay", name: "Replay" },
      { id: "limits", name: "Limits" },
      { id: "scaling", name: "Scaling" },
    ],
  },
  {
    title: "More",
    topics: [
      { id: "workflows", name: "Workflows" },
      { id: "monitoring", name: "Monitoring" },
      { id: "mcp", name: "MCP server" },
      { id: "api", name: "API" },
    ],
  },
];

export default function DocsPage() {
  return (
    <>
      <PageTop title="Docs." text="From the first job to the millionth." />
      <section aria-label="Documentation" className="border-t">
        <Frame>
          <Crosses />
          <div className="grid lg:grid-cols-[17rem_1fr]">
            <div className="hidden border-r lg:block">
              <DocsNav chapters={CHAPTERS} />
            </div>
            <div className="min-w-0">
              <DocsPicker chapters={CHAPTERS} />
              <Topics />
            </div>
          </div>
        </Frame>
      </section>
    </>
  );
}

function Topics() {
  return (
    <>
      <Topic id="quick-start" title="Quick start">
        <p>TaskFlow runs next to your app. Your app sends a job and moves on. A worker runs it, tries again when something fails, and keeps the result.</p>
        <p>Install the SDK, or send plain HTTP requests from any language.</p>
        <CodeBlock snippets={code.INSTALL} />
        <p>
          Then send your first job. It needs a type, which says what to do, and a payload, which says with what. TaskFlow saves the job before it answers, so a job you got an
          answer for can’t get lost.
        </p>
        <CodeBlock snippets={code.SEND} />
      </Topic>

      <Topic id="workers" title="Workers">
        <p>A worker runs your jobs. Write one function for each type of job, and TaskFlow takes care of retries, time limits and crashes.</p>
        <CodeBlock snippets={code.WORKER} />
        <p>Start as many workers as you like. When one of them stops, another one takes over its job.</p>
        <CodeBlock snippets={code.START_WORKER} />
        <p>
          You can also keep the code in your own app. Give TaskFlow the address of an endpoint, and it sends every job there as a signed request. Your answer decides what
          happens next.
        </p>
        <CodeBlock snippets={code.ENDPOINT} />
        <Facts
          head={["Your answer", "What TaskFlow does"]}
          rows={[
            ["2xx", "The job is done. The body becomes its result."],
            ["429, 5xx or no answer", "It waits and tries again."],
            ["Any other 4xx", "It stops at once, because another try can’t help."],
          ]}
        />
        <p>
          A worker can stop after the work is done but before it says so. Then the job runs a second time. Use <Name>job_id</Name> to make sure that nothing happens twice, such
          as charging a card.
        </p>
      </Topic>

      <Topic id="queues" title="Queues">
        <p>
          There are three queues: <Name>high</Name>, <Name>default</Name> and <Name>low</Name>. When all of them are full, six of ten jobs come from high, three from default and
          one from low. Urgent work goes first, and nothing waits forever.
        </p>
        <CodeBlock snippets={code.QUEUE} />
        <p>Pause a queue while you fix something. Its jobs wait and lose nothing.</p>
        <CodeBlock snippets={code.PAUSE} />
      </Topic>

      <Topic id="retries" title="Retries">
        <p>
          A job that fails tries again, three times in total if you don’t choose another number. The wait can double with every try, up to five minutes, and it is a little
          random, so thousands of jobs never come back at the same moment.
        </p>
        <p>
          With an idempotency key, the same job is only accepted once, even if your app sends it twice. The SDKs always send one, so a lost answer never creates a second job.
        </p>
        <CodeBlock snippets={code.ONCE} />
      </Topic>

      <Topic id="schedules" title="Schedules">
        <p>A schedule sends a job at the times you choose, in the time zone you choose. Each run is created exactly once, also when a server goes down at that moment.</p>
        <CodeBlock snippets={code.SCHEDULE} />
      </Topic>

      <Topic id="replay" title="Replay">
        <p>A job that runs out of tries isn’t thrown away. It keeps its payload, its error and its log, and waits for you.</p>
        <p>Fix what broke it, then run it again from the dashboard. Or run all jobs of one type again:</p>
        <CodeBlock snippets={code.REPLAY} />
      </Topic>

      <Topic id="limits" title="Limits">
        <p>
          A limit says how many jobs may run at the same time for each customer. When one customer sends a million jobs, they wait in their own line, and everyone else goes on
          as before.
        </p>
        <CodeBlock snippets={code.LIMIT} />
      </Topic>

      <Topic id="scaling" title="Scaling">
        <p>TaskFlow starts workers when jobs begin to wait, and stops them when there is nothing left to do. You choose the smallest and the largest number.</p>
        <CodeBlock snippets={code.SCALE} />
      </Topic>

      <Topic id="workflows" title="Workflows">
        <p>
          A workflow is a job made of steps. Every finished step is saved. When one fails, only that step runs again, and the workflow goes on from there. Steps inside{" "}
          <Name>Promise.all</Name> run at the same time.
        </p>
        <CodeBlock snippets={code.WORKFLOW} />
        <p>
          <Name>step.approval</Name> asks in your team’s chat and waits until someone approves, for a minute or for a month.
        </p>
      </Topic>

      <Topic id="monitoring" title="Monitoring">
        <p>
          The dashboard shows the timeline, the log and the result of every job. Write to the log with <Name>ctx.log</Name>. Your own tools can read the same numbers from{" "}
          <Name>/metrics</Name>, in the format of Prometheus.
        </p>
        <p>An alert tells your team when a job fails or takes longer than it should.</p>
        <CodeBlock snippets={code.ALERT} />
      </Topic>

      <Topic id="mcp" title="MCP server">
        <p>Connect Claude, or any other agent that speaks MCP, and run your jobs by asking.</p>
        <CodeBlock snippets={code.MCP} />
        <Facts
          head={["Tool", "What it does"]}
          rows={[
            ["list_jobs", "Finds jobs by type, queue or state"],
            ["get_job", "Reads the timeline, the log and the error of one job"],
            ["replay_jobs", "Runs failed jobs again"],
            ["create_schedule", "Sends a job at the times you ask for"],
          ]}
        />
      </Topic>

      <Topic id="api" title="API">
        <p>
          Every request needs your key in the header <Name>X-API-Key</Name>. Requests and answers are JSON, and all addresses start with <Name>/v1</Name>.
        </p>
        <Facts
          head={["Request", "What it does"]}
          rows={[
            ["POST /jobs", "Sends a job"],
            ["GET /jobs", "Lists jobs by state, type or queue"],
            ["GET /jobs/:id", "Reads one job with every try and its log"],
            ["POST /jobs/:id/retry", "Runs a failed or cancelled job again"],
            ["POST /jobs/:id/cancel", "Cancels a job that hasn’t started"],
            ["GET /dead-letter", "Lists the jobs that ran out of tries"],
            ["POST /dead-letter/replay", "Runs them again, all or by type or queue"],
            ["GET /queues", "Shows how many jobs wait in each queue"],
            ["POST /queues/:name/pause", "Pauses a queue"],
            ["POST /queues/:name/resume", "Starts it again"],
            ["GET /workers", "Lists the workers and what they do right now"],
            ["POST /schedules", "Creates a schedule"],
            ["PUT /targets/:job_type", "Sends a type of job to an endpoint in your app"],
            ["GET /stats", "Counts jobs and measures how long they take"],
          ]}
        />
      </Topic>
    </>
  );
}
