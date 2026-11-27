import { Redis } from "ioredis";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Promoter } from "../../src/coordinator/promoter.js";
import { delayedMember, keys } from "../../src/redis/keys.js";
import { LuaScript } from "../../src/redis/scripts.js";
import { LUA_DIR, TEST_REDIS_URL } from "./helpers.js";

let redis: Redis;
beforeAll(() => {
  redis = new Redis(TEST_REDIS_URL);
});
afterAll(async () => {
  await redis.quit();
});
beforeEach(async () => {
  await redis.flushdb();
});

describe("promote.lua", () => {
  const promoter = (batch = 1000) => new Promoter(redis, LuaScript.load(LUA_DIR, "promote.lua"), batch);

  it("moves only due jobs, into the queue encoded in the member", async () => {
    const now = Date.now();
    await redis.zadd(keys.delayed, now - 10, delayedMember("high", "a"));
    await redis.zadd(keys.delayed, now - 5, delayedMember("low", "b"));
    await redis.zadd(keys.delayed, now + 60_000, delayedMember("default", "future"));

    expect(await promoter().promoteDue(now)).toBe(2);
    expect(await redis.lrange(keys.queue("high"), 0, -1)).toEqual(["a"]);
    expect(await redis.lrange(keys.queue("low"), 0, -1)).toEqual(["b"]);
    expect(await redis.zrange(keys.delayed, 0, -1)).toEqual([delayedMember("default", "future")]);
  });

  it("never drops a member with an unknown queue: it goes to the lowest-priority list", async () => {
    await redis.zadd(keys.delayed, 1, "mystery|x", 2, "no-separator");
    await promoter().promoteDue(Date.now());
    expect((await redis.lrange(keys.queue("low"), 0, -1)).sort()).toEqual(["no-separator", "x"]);
  });

  it("drains more than one batch", async () => {
    const args: (string | number)[] = [];
    for (let i = 0; i < 25; i++) args.push(1, delayedMember("default", `j${i}`));
    await redis.zadd(keys.delayed, ...args);
    expect(await promoter(10).promoteDue(Date.now())).toBe(25);
    expect(await redis.llen(keys.queue("default"))).toBe(25);
    expect(await redis.zcard(keys.delayed)).toBe(0);
  });

  it("recovers when Redis has flushed its script cache (NOSCRIPT)", async () => {
    await redis.script("FLUSH");
    await redis.zadd(keys.delayed, 1, delayedMember("default", "z"));
    expect(await promoter().promoteDue(Date.now())).toBe(1);
  });
});
