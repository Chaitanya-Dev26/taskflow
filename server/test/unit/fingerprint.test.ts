import { describe, expect, it } from "vitest";
import { fingerprint, stableStringify } from "../../src/lib/fingerprint.js";

describe("fingerprint", () => {
  it("ignores object key order at every depth", () => {
    expect(fingerprint({ a: 1, b: { c: [1, { x: 1, y: 2 }], d: null } })).toBe(
      fingerprint({ b: { d: null, c: [1, { y: 2, x: 1 }] }, a: 1 }),
    );
  });

  it("distinguishes different values, array order and undefined-vs-missing consistently", () => {
    expect(fingerprint({ a: [1, 2] })).not.toBe(fingerprint({ a: [2, 1] }));
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: "1" }));
    expect(stableStringify({ a: 1, b: undefined })).toBe(stableStringify({ a: 1 }));
  });
});
