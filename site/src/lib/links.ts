const REPO = "https://github.com/Chaitanya-Dev26/taskflow";
const file = (path: string) => `${REPO}/blob/main/${path}`;

export const LINKS = {
  repo: REPO,
  integration: file("docs/integration.md"),
  reference: file("docs/reference.md"),
  design: file("docs/design.md"),
  benchmarks: file("docs/benchmarks.md"),
  chaos: file("chaos/test_chaos.py"),
  production: file("docs/integration.md#step-1-run-taskflow"),
  issues: `${REPO}/issues`,
  exampleShop: `${REPO}/tree/main/examples/shop`,
} as const;
