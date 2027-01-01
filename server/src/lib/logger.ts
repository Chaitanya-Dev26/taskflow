import { pino, type DestinationStream } from "pino";

/** Request headers that hold a secret. They must never reach the logs. */
const SECRET_HEADERS = ['req.headers["x-api-key"]', "req.headers.authorization", "req.headers.cookie"];

export function createLogger(service: string, level = process.env.LOG_LEVEL ?? "info", destination?: DestinationStream) {
  return pino({ level, base: { service }, redact: SECRET_HEADERS }, destination);
}

export type Logger = ReturnType<typeof createLogger>;
