import type { GeneratedQuiz } from "./schemas";

export type QuizJobStatus =
  | "queued"
  | "uploading"
  | "processing_video"
  | "generating_quiz"
  | "validating_schema"
  | "completed"
  | "failed";

export interface QuizJob {
  id: string;
  mode: "gemini" | "mock";
  status: QuizJobStatus;
  progress: number;
  detail: string;
  createdAt: number;
  updatedAt: number;
  result?: GeneratedQuiz;
  error?: string;
}

// Keep across Next.js dev hot-reloads
const globalForJobs = globalThis as unknown as { __aiQuizJobs?: Map<string, QuizJob> };
const jobMap = globalForJobs.__aiQuizJobs ?? new Map<string, QuizJob>();
globalForJobs.__aiQuizJobs = jobMap;

export function createQuizJob(id: string, mode: "gemini" | "mock"): QuizJob {
  const now = Date.now();
  const job: QuizJob = {
    id,
    mode,
    status: "queued",
    progress: 5,
    detail: "Đã nhận job vào hàng đợi (HTTP 202 Accepted)...",
    createdAt: now,
    updatedAt: now,
  };
  jobMap.set(id, job);
  return job;
}

export function updateQuizJob(id: string, patch: Partial<QuizJob>): QuizJob | undefined {
  const current = jobMap.get(id);
  if (!current) return undefined;
  const updated: QuizJob = {
    ...current,
    ...patch,
    updatedAt: Date.now(),
  };
  jobMap.set(id, updated);
  return updated;
}

export function getQuizJob(id: string): QuizJob | undefined {
  return jobMap.get(id);
}
