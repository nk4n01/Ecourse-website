import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { createQuizJob, updateQuizJob, type QuizJobStatus } from "@/features/ai-quiz/job-store";
import { runNativeMultimodalPipeline } from "@/features/ai-quiz/gemini-pipeline";
import { DEMO_SAMPLE_QUIZ } from "@/features/ai-quiz/schemas";

export const runtime = "nodejs";

async function runMockWorker(jobId: string, durationSeconds?: number) {
  const steps: Array<{ status: QuizJobStatus; progress: number; detail: string; waitMs: number }> = [
    { status: "uploading", progress: 25, detail: "Đang nạp video vào Multimodal Pipeline (Demo Offline)...", waitMs: 500 },
    { status: "processing_video", progress: 50, detail: "Đang trích xuất Audio + 1 FPS Frames & Semantic Chunking...", waitMs: 650 },
    { status: "generating_quiz", progress: 75, detail: "Đang sinh câu hỏi theo Thang đo Bloom (30-40-30) + Distractors...", waitMs: 650 },
    { status: "validating_schema", progress: 92, detail: "Đang kiểm định JSON Schema bằng Zod v4 & Grounding Timestamp...", waitMs: 450 },
  ];

  for (const s of steps) {
    updateQuizJob(jobId, { status: s.status, progress: s.progress, detail: s.detail });
    await new Promise((r) => setTimeout(r, s.waitMs));
  }

  // Scale sample timestamps smoothly if user uploaded a short local video
  const result = {
    ...DEMO_SAMPLE_QUIZ,
    questions: DEMO_SAMPLE_QUIZ.questions.map((q, idx) => {
      if (typeof durationSeconds === "number" && durationSeconds > 15 && durationSeconds < 190) {
        const scaled = Math.max(5, Math.floor(((idx + 1) / (DEMO_SAMPLE_QUIZ.questions.length + 1)) * durationSeconds));
        return { ...q, timestamp_seconds: scaled };
      }
      return q;
    }),
  };

  updateQuizJob(jobId, {
    status: "completed",
    progress: 100,
    detail: "Hoàn tất! Bộ câu hỏi đạt 100% chuẩn Zod v4 Schema (sẵn sàng duyệt HITL).",
    result,
  });
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const mode = formData.get("mode") === "gemini" ? "gemini" : "mock";
    const questionCountRaw = Number(formData.get("questionCount") || 5);
    const questionCount = Number.isFinite(questionCountRaw)
      ? Math.min(12, Math.max(3, Math.floor(questionCountRaw)))
      : 5;
    const glossary = String(formData.get("glossary") || "");
    const selectedModel = String(formData.get("model") || "gemini-3.5-flash-lite").trim();
    const durationRaw = Number(formData.get("durationSeconds") || 0);
    const durationSeconds = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : undefined;

    const jobId = randomUUID();

    if (mode === "mock") {
      createQuizJob(jobId, "mock");
      void runMockWorker(jobId, durationSeconds);
      return NextResponse.json(
        { jobId, status: "queued", message: "Accepted (202) — Background Worker started (Offline Demo)" },
        { status: 202 },
      );
    }

    // Live Gemini 2.5 Flash Native Multimodal Mode
    const apiKey =
      String(formData.get("apiKey") || "").trim() || (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chưa có GEMINI_API_KEY. Hãy nhập API Key trên giao diện hoặc thêm vào .env.local (hoặc chọn chế độ Chạy mẫu Offline)." },
        { status: 400 },
      );
    }

    const file = formData.get("video");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn một tệp video (.mp4 / .webm) để chạy Live Gemini Multimodal." },
        { status: 400 },
      );
    }

    // Guardrail: keep demo uploads reasonable (< 250 MB)
    if (file.size > 250 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Video vượt quá 250MB. Cho demo trực tiếp nên dùng video 2–10 phút (< 250MB)." },
        { status: 400 },
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const videoBuffer = Buffer.from(arrayBuffer);
    const mimeType = file.type || "video/mp4";
    const fileName = file.name || "lecture.mp4";

    createQuizJob(jobId, "gemini");

    // Fire-and-forget Background Worker (Async Architecture)
    void (async () => {
      try {
        const result = await runNativeMultimodalPipeline({
          apiKey,
          model: selectedModel,
          videoBuffer,
          mimeType,
          fileName,
          questionCount,
          glossary,
          durationSeconds,
          onProgress: (stage, progress, detail) => {
            updateQuizJob(jobId, { status: stage as QuizJobStatus, progress, detail });
          },
        });

        updateQuizJob(jobId, {
          status: "completed",
          progress: 100,
          detail: `Hoàn tất! Model ${selectedModel} đã sinh Quiz đạt 100% chuẩn Zod v4 Schema.`,
          result,
        });
      } catch (err) {
        updateQuizJob(jobId, {
          status: "failed",
          progress: 100,
          detail: "Xử lý thất bại",
          error: err instanceof Error ? err.message : "Lỗi không xác định khi gọi Gemini API.",
        });
      }
    })();

    return NextResponse.json(
      { jobId, status: "queued", message: "Accepted (202) — Async AI Worker started" },
      { status: 202 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi xử lý yêu cầu." },
      { status: 500 },
    );
  }
}
