/** One question and what Claude does about it. */
type Scene = {
  /** On the button that plays the scene. */
  label: string;
  prompt: string;
  /** The tool of TaskFlow's MCP server that Claude uses. */
  tool: string;
  answer: string;
};

/** The next Monday at 9, as in "Monday 4 January". It stays on one line. */
function nextMonday() {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((8 - now.getDay()) % 7), 9);
  if (monday < now) monday.setDate(monday.getDate() + 7);
  return monday.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replaceAll(" ", "\u00a0");
}

/** They follow each other like one conversation: what the second scene repairs, stays repaired in the third. */
export const SCENES: Scene[] = [
  {
    label: "What failed?",
    prompt: "What failed today?",
    tool: "list_jobs",
    answer:
      "Five jobs. Four invoices failed because the payment provider was down. It’s back, so I can run them again. The import needs a fix first: its file has no “total” column.",
  },
  {
    label: "Replay invoices",
    prompt: "Replay the failed invoices",
    tool: "replay_jobs",
    answer: "Done. All four invoices went out this time. The import is still waiting for a file with a “total” column.",
  },
  {
    label: "Weekly report",
    prompt: "Send the sales report every Monday at 9",
    tool: "create_schedule",
    answer: `It’s on the schedule. The first report goes out on ${nextMonday()}, at 09:00.`,
  },
];
