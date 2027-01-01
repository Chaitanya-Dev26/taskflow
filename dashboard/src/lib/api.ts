"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseQueryOptions } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { BASE_PATH } from "./base-path";
import type { Job, JobDetail, JobState, QueueStats, Schedule, Stats, Target, Worker } from "./types";

/** All calls go through the dashboard's own server-side proxy (/api/tf), which holds the
 *  TaskFlow API key. The key never reaches the browser. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_PATH}/api/tf${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data?.error?.message ?? `HTTP ${res.status}`, res.status, data?.error?.code);
  return data as T;
}

export const POLL_MS = 2000;

/**
 * For data that the sidebar and a page both show. React takes over the server's HTML in parts, so
 * the sidebar can have its answer before the page starts. The page must still start without data,
 * because that is what the server sent (ISSUE-045).
 */
function useSharedQuery<T>(options: UseQueryOptions<T>) {
  const started = useSyncExternalStore(() => () => {}, () => true, () => false);
  const { data, isLoading } = useQuery(options);
  return started ? { data, isLoading } : { data: undefined, isLoading: true };
}

export function useStats(windowMin: number) {
  return useSharedQuery({
    queryKey: ["stats", windowMin],
    queryFn: () => api<Stats>(`/v1/stats?window_min=${windowMin}`),
    refetchInterval: POLL_MS,
    placeholderData: keepPreviousData,
  });
}

export function useQueues() {
  return useSharedQuery({ queryKey: ["queues"], queryFn: () => api<{ queues: QueueStats[] }>("/v1/queues"), refetchInterval: POLL_MS });
}

export function useWorkers() {
  return useQuery({ queryKey: ["workers"], queryFn: () => api<{ workers: Worker[] }>("/v1/workers"), refetchInterval: POLL_MS });
}

export interface JobFilter {
  state?: JobState | "";
  type?: string;
  queue?: string;
}

export function useJobs(filter: JobFilter, cursor: string | null, limit = 25, path = "/v1/jobs") {
  const qs = new URLSearchParams();
  if (filter.state) qs.set("state", filter.state);
  if (filter.type) qs.set("type", filter.type);
  if (filter.queue) qs.set("queue", filter.queue);
  if (cursor) qs.set("cursor", cursor);
  qs.set("limit", String(limit));
  return useQuery({
    queryKey: [path, filter, cursor, limit],
    queryFn: () => api<{ jobs: Job[]; next_cursor: string | null }>(`${path}?${qs}`),
    refetchInterval: POLL_MS,
    placeholderData: keepPreviousData,
  });
}

export function useJob(id: string) {
  return useQuery({
    queryKey: ["job", id],
    queryFn: () => api<{ job: JobDetail }>(`/v1/jobs/${id}`),
    refetchInterval: (q) => {
      const s = q.state.data?.job.state;
      return s && ["succeeded", "dead", "cancelled"].includes(s) ? false : 1000;
    },
  });
}

export function useSchedules() {
  return useQuery({ queryKey: ["schedules"], queryFn: () => api<{ schedules: Schedule[] }>("/v1/schedules"), refetchInterval: 5000 });
}

export function useTargets() {
  return useQuery({ queryKey: ["targets"], queryFn: () => api<{ targets: Target[] }>("/v1/targets"), refetchInterval: 10_000 });
}

/** POST/PATCH/DELETE helper that refreshes everything afterwards. */
export function useAction<TVars, TResult = unknown>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries() });
}
