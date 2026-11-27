import type { Redis } from "../redis/client.js";
import { QUEUES, keys } from "../redis/keys.js";
import { jobsPromoted } from "../lib/metrics.js";
import { LuaScript } from "../redis/scripts.js";

/** Moves due delayed/retrying jobs from `tf:delayed` to their ready lists (atomic Lua). */
export class Promoter {
  constructor(
    private readonly redis: Redis,
    private readonly script: LuaScript,
    private readonly batchSize = 1000,
  ) {}

  /** Promote everything that is due now. Returns the number of jobs promoted. */
  async promoteDue(nowMs = Date.now()): Promise<number> {
    let total = 0;
    for (;;) {
      const n = Number(
        await this.script.run(
          this.redis,
          [keys.delayed, ...QUEUES.map((q) => keys.queue(q))],
          [nowMs, this.batchSize, ...QUEUES],
        ),
      );
      total += n;
      if (n) jobsPromoted.inc(n);
      if (n < this.batchSize) return total;
    }
  }
}
