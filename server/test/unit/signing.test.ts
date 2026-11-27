import { describe, expect, it } from "vitest";
import { signatureHeader, verifySignature } from "../../src/lib/signing.js";
import { isBlockedAddress } from "../../src/lib/ssrf.js";

// Same vector is asserted in worker/tests/test_http_targets.py: both languages must agree.
const SECRET = "whsec_test_vector";
const BODY = '{"job_id":"abc","n":1}';
const HEADER = "t=1795000000,v1=e7a31cb26c77c039a3e1b17a42141c1c0b207ed1d956422db6a97696acbe2ee5";

describe("signatures", () => {
  it("matches the cross-language test vector", () => {
    expect(signatureHeader(SECRET, BODY, 1795000000)).toBe(HEADER);
    expect(verifySignature(SECRET, BODY, HEADER, 300, 1795000100)).toBe(true);
  });

  it("rejects tampering, wrong secret, replay and garbage", () => {
    expect(verifySignature(SECRET, BODY + " ", HEADER, 300, 1795000000)).toBe(false);
    expect(verifySignature("other", BODY, HEADER, 300, 1795000000)).toBe(false);
    expect(verifySignature(SECRET, BODY, HEADER, 300, 1795000301)).toBe(false);
    expect(verifySignature(SECRET, BODY, "garbage", 300, 1795000000)).toBe(false);
    expect(verifySignature(SECRET, BODY, undefined)).toBe(false);
  });
});

describe("SSRF guard", () => {
  it.each([
    ["127.0.0.1", true], ["10.1.2.3", true], ["172.20.0.5", true], ["192.168.1.1", true],
    ["169.254.169.254", true], ["100.64.0.1", true], ["::1", true], ["::ffff:10.0.0.1", true],
    ["fd00::1", true], ["0.0.0.0", true], ["8.8.8.8", false], ["2606:4700:4700::1111", false],
  ])("%s blocked=%s", (ip, blocked) => {
    expect(isBlockedAddress(ip)).toBe(blocked);
  });
});
