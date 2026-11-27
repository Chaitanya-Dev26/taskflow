import path from "node:path";
import { runner } from "node-pg-migrate";
import pg from "pg";
import { Redis } from "ioredis";

/** Integration tests use their own database and Redis DB index so they never touch dev data. */
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://taskflow:taskflow@localhost:55432/taskflow";
export const TEST_DB_URL = process.env.TEST_DATABASE_URL ?? "postgres://taskflow:taskflow@localhost:55432/taskflow_test";
export const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? "redis://localhost:56379/15";

export async function setupTestDb(): Promise<void> {
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'taskflow_test'");
  if (exists.rowCount === 0) await admin.query("CREATE DATABASE taskflow_test");
  await admin.end();
  await runner({
    databaseUrl: TEST_DB_URL,
    dir: path.resolve(import.meta.dirname, "../../migrations"),
    direction: "up",
    migrationsTable: "pgmigrations",
    log: () => {},
  });
}

export async function resetState(db: pg.Pool, redis: Redis): Promise<void> {
  await db.query("TRUNCATE jobs, job_attempts, job_logs, workers, outbox RESTART IDENTITY CASCADE");
  await redis.flushdb();
}
