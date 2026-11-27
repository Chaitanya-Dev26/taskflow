import type { Logger } from "../lib/logger.js";

/**
 * Runs `fn` every `intervalMs`, never overlapping with itself. Errors are logged, not thrown,
 * so one bad tick (e.g. Redis briefly down) doesn't kill the coordinator.
 */
export class IntervalLoop {
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;

  constructor(
    private readonly name: string,
    private readonly intervalMs: number,
    private readonly fn: () => Promise<unknown>,
    private readonly logger: Logger,
  ) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), this.intervalMs);
    void this.tick();
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = (async () => {
      try {
        await this.fn();
      } catch (err) {
        this.logger.error({ err, loop: this.name }, "loop tick failed");
      }
    })();
    try {
      await this.running;
    } finally {
      this.running = null;
    }
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.running;
  }
}
