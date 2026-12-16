import { NextResponse } from "next/server";
import { getQuizJob } from "@/features/ai-quiz/job-store";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await context.params;
  const job = getQuizJob(jobId);

  if (!job) {
    return NextResponse.json({ error: "Không tìm thấy job_id này." }, { status: 404 });
  }

  return NextResponse.json({
    id: job.id,
    mode: job.mode,
    status: job.status,
    progress: job.progress,
    detail: job.detail,
    elapsedMs: job.updatedAt - job.createdAt,
    result: job.result,
    error: job.error,
  });
}
