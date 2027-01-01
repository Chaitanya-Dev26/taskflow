import type { Brand } from "./brands";
import type { Language } from "./highlight";

type Sample = { label: string; icon: Brand; language: Language; code: string };
type SampleGroup = { label: string; icon: Brand; via: "SDK" | "HTTP API"; samples: Sample[] };

/** How to send a job in each language. Every sample sends the same one: a welcome email, five minutes after the sign-up. */
export const SAMPLES: SampleGroup[] = [
  {
    label: "Node.js",
    icon: "nodedotjs",
    via: "SDK",
    samples: [
      {
        label: "TypeScript",
        icon: "typescript",
        language: "ts",
        code: `import { TaskFlowClient } from "@taskflow/client";

const taskflow = new TaskFlowClient({
  baseUrl: process.env.TASKFLOW_URL!,
  apiKey: process.env.TASKFLOW_API_KEY!,
});

const job = await taskflow.enqueue(
  "send_welcome_email",
  { userId: 42 },
  { delay: "5m", maxAttempts: 5 },
);

console.log(job.id, job.state); // scheduled`,
      },
      {
        label: "Next.js",
        icon: "nextdotjs",
        language: "ts",
        code: `// app/signup/route.ts
import { taskflow } from "@/lib/taskflow";

export async function POST(req: Request) {
  const user = await createUser(await req.json());

  await taskflow.enqueue(
    "send_welcome_email",
    { userId: user.id },
    { delay: "5m" },
  );

  return Response.json(user, { status: 201 });
}`,
      },
      {
        label: "Express",
        icon: "express",
        language: "ts",
        code: `import express from "express";
import { taskflow } from "./taskflow.js";

const app = express();
app.use(express.json());

app.post("/signup", async (req, res) => {
  const user = await createUser(req.body);

  await taskflow.enqueue(
    "send_welcome_email",
    { userId: user.id },
    { delay: "5m" },
  );

  res.status(201).json(user);
});`,
      },
    ],
  },
  {
    label: "Python",
    icon: "python",
    via: "SDK",
    samples: [
      {
        label: "Python",
        icon: "python",
        language: "python",
        code: `import os
from taskflow_client import TaskFlow

taskflow = TaskFlow(
    os.environ["TASKFLOW_URL"],
    api_key=os.environ["TASKFLOW_API_KEY"],
)

job = taskflow.enqueue(
    "send_welcome_email",
    {"userId": 42},
    delay="5m",
    max_attempts=5,
)

print(job["id"], job["state"])  # scheduled`,
      },
      {
        label: "FastAPI",
        icon: "fastapi",
        language: "python",
        code: `from fastapi import FastAPI
from .taskflow import taskflow

app = FastAPI()


@app.post("/signup", status_code=201)
def signup(data: SignupData):
    user = create_user(data)

    taskflow.enqueue(
        "send_welcome_email",
        {"userId": user.id},
        delay="5m",
    )

    return user`,
      },
      {
        label: "Django",
        icon: "django",
        language: "python",
        code: `from django.http import JsonResponse
from .taskflow import taskflow


def signup(request):
    user = create_user(request.POST)

    taskflow.enqueue(
        "send_welcome_email",
        {"userId": user.id},
        delay="5m",
    )

    return JsonResponse({"id": user.id}, status=201)`,
      },
    ],
  },
  {
    label: "Go",
    icon: "go",
    via: "HTTP API",
    samples: [
      {
        label: "Go",
        icon: "go",
        language: "go",
        code: `body, _ := json.Marshal(map[string]any{
	"type":         "send_welcome_email",
	"payload":      map[string]any{"userId": 42},
	"delay_ms":     300000,
	"max_attempts": 5,
})

url := os.Getenv("TASKFLOW_URL") + "/v1/jobs"
req, _ := http.NewRequest("POST", url, bytes.NewReader(body))
req.Header.Set("X-API-Key", os.Getenv("TASKFLOW_API_KEY"))
req.Header.Set("Content-Type", "application/json")

res, err := http.DefaultClient.Do(req)
if err != nil {
	log.Fatal(err)
}
defer res.Body.Close()

fmt.Println(res.Status) // 202 Accepted`,
      },
    ],
  },
  {
    label: "Ruby",
    icon: "ruby",
    via: "HTTP API",
    samples: [
      {
        label: "Ruby",
        icon: "ruby",
        language: "ruby",
        code: `require "json"
require "net/http"

job = {
  type: "send_welcome_email",
  payload: { userId: 42 },
  delay_ms: 300_000,
  max_attempts: 5,
}

res = Net::HTTP.post(
  URI(ENV.fetch("TASKFLOW_URL") + "/v1/jobs"),
  job.to_json,
  "X-API-Key" => ENV.fetch("TASKFLOW_API_KEY"),
  "Content-Type" => "application/json",
)

puts res.code # 202`,
      },
    ],
  },
  {
    label: "PHP",
    icon: "php",
    via: "HTTP API",
    samples: [
      {
        label: "PHP",
        icon: "php",
        language: "php",
        code: `$ch = curl_init(getenv("TASKFLOW_URL") . "/v1/jobs");

curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        "X-API-Key: " . getenv("TASKFLOW_API_KEY"),
        "Content-Type: application/json",
    ],
    CURLOPT_POSTFIELDS => json_encode([
        "type" => "send_welcome_email",
        "payload" => ["userId" => 42],
        "delay_ms" => 300000,
        "max_attempts" => 5,
    ]),
]);

$job = json_decode(curl_exec($ch))->job;`,
      },
    ],
  },
  {
    label: "Java",
    icon: "openjdk",
    via: "HTTP API",
    samples: [
      {
        label: "Java",
        icon: "openjdk",
        language: "java",
        code: `var job = """
    {
      "type": "send_welcome_email",
      "payload": { "userId": 42 },
      "delay_ms": 300000,
      "max_attempts": 5
    }""";

var url = URI.create(System.getenv("TASKFLOW_URL") + "/v1/jobs");
var request = HttpRequest.newBuilder(url)
    .header("X-API-Key", System.getenv("TASKFLOW_API_KEY"))
    .header("Content-Type", "application/json")
    .POST(BodyPublishers.ofString(job))
    .build();

var response = HttpClient.newHttpClient()
    .send(request, BodyHandlers.ofString());

System.out.println(response.statusCode()); // 202`,
      },
    ],
  },
  {
    label: ".NET",
    icon: "dotnet",
    via: "HTTP API",
    samples: [
      {
        label: ".NET",
        icon: "dotnet",
        language: "csharp",
        code: `using System.Net.Http.Json;

var http = new HttpClient();
http.DefaultRequestHeaders.Add(
    "X-API-Key",
    Environment.GetEnvironmentVariable("TASKFLOW_API_KEY"));

var url = Environment.GetEnvironmentVariable("TASKFLOW_URL") + "/v1/jobs";

var response = await http.PostAsJsonAsync(url, new
{
    type = "send_welcome_email",
    payload = new { userId = 42 },
    delay_ms = 300000,
    max_attempts = 5,
});

Console.WriteLine((int)response.StatusCode); // 202`,
      },
    ],
  },
  {
    label: "cURL",
    icon: "curl",
    via: "HTTP API",
    samples: [
      {
        label: "cURL",
        icon: "curl",
        language: "shell",
        code: `curl -X POST "$TASKFLOW_URL/v1/jobs" \\
  -H "X-API-Key: $TASKFLOW_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "type": "send_welcome_email",
    "payload": { "userId": 42 },
    "delay_ms": 300000,
    "max_attempts": 5
  }'

# 202 Accepted`,
      },
    ],
  },
];
