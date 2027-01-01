import assert from "node:assert/strict";
import { test } from "node:test";
import { sign } from "./signature.ts";

test("matches the signature the TypeScript and Python SDKs are tested with", async () => {
  // The same values as in sdk/ts/test/client.test.ts.
  const header = await sign("whsec_test_vector", '{"job_id":"abc","n":1}', 1795000000);
  assert.equal(header, "t=1795000000,v1=e7a31cb26c77c039a3e1b17a42141c1c0b207ed1d956422db6a97696acbe2ee5");
});
