import { pino, type DestinationStream } from "pino";

/** Must never reach the logs: headers that hold a secret, and the data of customers' jobs. */
const SECRETS = [
  'req.headers["x-api-key"]',
  "req.headers.authorization",
  "req.headers.cookie",
  "input.payload",
  "result.deleted.payload",
];

export function createLogger(service: string, level = process.env.LOG_LEVEL ?? "info", destination?: DestinationStream) {
  return pino({ level, base: { service }, redact: SECRETS }, destination);
}

export type Logger = ReturnType<typeof createLogger>;
