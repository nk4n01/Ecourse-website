"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Code2,
  Coins,
  Edit3,
  FileVideo,
  Play,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import {
  BLOOM_LABELS,
  computeSeekTime,
  formatTimestamp,
  type GeneratedQuiz,
  type QuizQuestion,
} from "./schemas";

type DemoTab = "student" | "review" | "json" | "cost";

interface CostEstimateRow {
  id: string;
  name: string;
  approach: string;
  visualContext: string;
  costUsd: number;
  tokensLabel: string;
  highlight?: boolean;
}

/**
 * Ước tính chi phí tham khảo theo thời lượng video (giây):
 * - Native Multimodal: ~258 token/s (video 1 FPS) + ~32 token/s (audio) ≈ 290 token/giây
 * - Output JSON (5-10 câu hỏi): ~1.500 output tokens
 * - Modular ASR + Text LLM: Deepgram Nova (~$0.0043/phút) + Text LLM nhẹ
 */
function buildCostEstimates(durationSec: number): CostEstimateRow[] {
  const safeSec = Math.max(60, Math.round(durationSec || 300));
  const mins = safeSec / 60;
  const videoInputTokens = safeSec * 290;
  const outputTokens = 1500;

  const calc = (inPer1M: number, outPer1M: number) =>
    (videoInputTokens / 1_000_000) * inPer1M + (outputTokens / 1_000_000) * outPer1M;

  return [
    {
      id: "modular-asr",
      name: "Hướng 1: Deepgram / Whisper + Text LLM",
      approach: "Modular (Audio only)",
      visualContext: "Không thấy code/slide",
      costUsd: mins * 0.0045 + 0.001,
      tokensLabel: `${mins.toFixed(1)} phút audio + ~${Math.round(mins * 180)} text tokens`,
    },
    {
      id: "gemini-3.5-flash-lite",
      name: "Hướng 2: gemini-3.5-flash-lite",
      approach: "Native Multimodal (1 FPS)",
      visualContext: "Đọc tốt slide & code",
      costUsd: calc(0.1, 0.4),
      tokensLabel: `~${Math.round(videoInputTokens / 1000)}k input tokens`,
      highlight: true,
    },
    {
      id: "gemini-3.5-flash",
      name: "Hướng 2: gemini-3.5-flash / 3.8-flash",
      approach: "Native Multimodal (1 FPS)",
      visualContext: "Đọc xuất sắc slide & code",
      costUsd: calc(0.3, 2.5),
      tokensLabel: `~${Math.round(videoInputTokens / 1000)}k input tokens`,
    },
    {
      id: "gemini-3.1-pro-preview",
      name: "Hướng 2: gemini-3.1-pro-preview",
      approach: "Native Multimodal (Pro)",
      visualContext: "Suy luận sâu thuật toán/code",
      costUsd: calc(1.25, 10.0),
      tokensLabel: `~${Math.round(videoInputTokens / 1000)}k input tokens`,
    },
  ];
}

interface JobPollResponse {
  id: string;
  mode: "gemini" | "mock";
  status: string;
  progress: number;
  detail: string;
  elapsedMs: number;
  result?: GeneratedQuiz;
  error?: string;
}

const GEMINI_MODEL_OPTIONS = [
  { id: "gemini-3.5-flash-lite", label: "gemini-3.5-flash-lite (Nhanh & Khuyên dùng)" },
  { id: "gemini-3.5-flash", label: "gemini-3.5-flash (Cân bằng chất lượng)" },
  { id: "gemini-3.8-flash", label: "gemini-3.8-flash (Flash thế hệ mới)" },
  { id: "gemini-3.1-pro-preview", label: "gemini-3.1-pro-preview (Suy luận sâu)" },
  { id: "gemini-flash-latest", label: "gemini-flash-latest (Flash mới nhất)" },
  { id: "gemini-pro-latest", label: "gemini-pro-latest (Pro mới nhất)" },
] as const;

export function AiQuizDemoClient() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string>("");
  const [durationSeconds, setDurationSeconds] = useState<number>(0);

  const [mode, setMode] = useState<"gemini" | "mock">("gemini");
  const [model, setModel] = useState<string>("gemini-3.5-flash-lite");
  const [apiKey, setApiKey] = useState<string>("");
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [glossary, setGlossary] = useState<string>(
    "Docker, Container, Image, Dockerfile, Docker Hub, Virtual Machine, Kernel, Port, Volume",
  );

  const [job, setJob] = useState<JobPollResponse | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>("");

  const [quiz, setQuiz] = useState<GeneratedQuiz | null>(null);
  const [published, setPublished] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<DemoTab>("review");
  const [simMinutes, setSimMinutes] = useState<number | null>(null);

  // Student quiz state
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState<boolean>(false);
  const [seekToast, setSeekToast] = useState<string>("");

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoFile(file);
    setVideoUrl(URL.createObjectURL(file));
    setErrorMsg("");
  }

  function seekToTimestamp(ts: number) {
    const target = computeSeekTime(ts, 5);
    if (videoRef.current) {
      videoRef.current.currentTime = target;
      void videoRef.current.play().catch(() => {});
      setSeekToast(
        `Đã tua về ${formatTimestamp(target)} (mốc gốc ${formatTimestamp(ts)}, lùi buffer -5s)`,
      );
    } else {
      setSeekToast(
        `Mốc gốc ${formatTimestamp(ts)} → cần tải video lên để tự động tua về ${formatTimestamp(target)}`,
      );
    }
    setTimeout(() => setSeekToast(""), 3500);
  }

  async function handleGenerate() {
    setErrorMsg("");
    setIsRunning(true);
    setQuiz(null);
    setAnswers({});
    setSubmitted(false);
    setPublished(false);
    setJob(null);

    try {
      const fd = new FormData();
      fd.append("mode", mode);
      fd.append("questionCount", String(questionCount));
      fd.append("glossary", glossary);
      if (durationSeconds > 0) fd.append("durationSeconds", String(Math.floor(durationSeconds)));
      if (mode === "gemini") {
        fd.append("model", model);
        if (apiKey.trim()) fd.append("apiKey", apiKey.trim());
        if (videoFile) fd.append("video", videoFile);
      }

      const res = await fetch("/api/demo/ai-quiz", { method: "POST", body: fd });
      const data = (await res.json()) as { jobId?: string; error?: string };

      if (!res.ok || !data.jobId) {
        setErrorMsg(data.error || "Không thể khởi tạo job tạo Quiz.");
        setIsRunning(false);
        return;
      }

      // Poll Async Worker status every 700ms
      const jobId = data.jobId;
      const poll = async () => {
        const pollRes = await fetch(`/api/demo/ai-quiz/${jobId}`);
        const pollData = (await pollRes.json()) as JobPollResponse;
        setJob(pollData);

        if (pollData.status === "completed" && pollData.result) {
          setQuiz(pollData.result);
          setIsRunning(false);
          setActiveTab("review"); // Mở tab HITL trước cho Giảng viên duyệt
          return;
        }
        if (pollData.status === "failed") {
          setErrorMsg(pollData.error || "AI Worker gặp lỗi.");
          setIsRunning(false);
          return;
        }
        setTimeout(() => void poll(), 700);
      };

      void poll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi kết nối server.");
      setIsRunning(false);
    }
  }

  function updateQuestion(idx: number, patch: Partial<QuizQuestion>) {
    if (!quiz) return;
    const next = [...quiz.questions];
    next[idx] = { ...next[idx], ...patch };
    setQuiz({ ...quiz, questions: next });
  }

  function deleteQuestion(idx: number) {
    if (!quiz || quiz.questions.length <= 1) return;
    setQuiz({ ...quiz, questions: quiz.questions.filter((_, i) => i !== idx) });
  }

  const score = quiz
    ? quiz.questions.reduce((acc, q, idx) => {
        const key = q.id || String(idx);
        return acc + (answers[key] === q.correct_index ? 1 : 0);
      }, 0)
    : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 bg-[#0F294A] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-300">
              Seminar Nhóm 12 • UIT • AI Engineering Demo
            </p>
            <h1 className="text-xl font-bold">
              Video → Quiz AI Studio (Khai Sáng LMS)
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-white/10 px-3 py-1 font-medium">
              Async HTTP 202 Queue
            </span>
            <span className="rounded-full bg-white/10 px-3 py-1 font-medium">
              Gemini 3.5 Multimodal
            </span>
            <span className="rounded-full bg-teal-500/25 px-3 py-1 font-medium text-teal-200">
              Zod v4 Structured Output
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Sticky Video + Pipeline Controls */}
        <section className="space-y-5 lg:col-span-5 lg:sticky lg:top-6 lg:self-start">
          {/* Video Player Card */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2 font-semibold text-slate-800">
                <FileVideo className="h-4 w-4 shrink-0 text-teal-600" />
                <span className="truncate text-sm">
                  {videoFile
                    ? `${videoFile.name} (${(videoFile.size / (1024 * 1024)).toFixed(1)} MB)`
                    : "Video Bài giảng (.mp4)"}
                </span>
              </div>
              <label className="cursor-pointer rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">
                <span className="inline-flex items-center gap-1.5">
                  <Upload className="h-3.5 w-3.5" /> Chọn video (.mp4)
                </span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  className="hidden"
                  onChange={handleFileChange}
                />
              </label>
            </div>

            <div className="bg-slate-950">
              {videoUrl ? (
                <video
                  ref={videoRef}
                  src={videoUrl}
                  controls
                  onLoadedMetadata={(e) => setDurationSeconds(e.currentTarget.duration)}
                  className="aspect-video w-full"
                />
              ) : (
                <div className="flex aspect-video flex-col items-center justify-center p-6 text-center text-slate-400">
                  <Play className="mb-2 h-10 w-10 text-teal-400/70" />
                  <p className="text-sm font-medium text-slate-200">
                    Chưa chọn video bài giảng
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Chọn file .mp4 để test tua timestamp trực tiếp (hoặc chạy Offline Demo ngay bên dưới)
                  </p>
                </div>
              )}
            </div>

            {seekToast && (
              <div className="bg-teal-50 px-4 py-2 text-xs font-medium text-teal-800 border-t border-teal-100">
                ⏱ {seekToast}
              </div>
            )}
          </div>

          {/* Pipeline Configuration Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#0F294A]">
              Cấu hình AI Pipeline
            </h2>

            {/* Mode Switch */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode("gemini")}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  mode === "gemini"
                    ? "border-blue-600 bg-blue-50 text-blue-900 font-semibold"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <div>🤖 Live Gemini 3.5 Flash Lite</div>
                <div className="mt-0.5 text-[11px] font-normal opacity-80">
                  Native Multimodal (Audio + 1 FPS)
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode("mock")}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  mode === "mock"
                    ? "border-teal-600 bg-teal-50 text-teal-900 font-semibold"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <div>🧪 Mock Sandbox</div>
                <div className="mt-0.5 text-[11px] font-normal opacity-80">
                  Test UI & Async không tốn quota
                </div>
              </button>
            </div>

            {mode === "gemini" && (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Chọn Model Gemini (So sánh chất lượng & tốc độ)
                  </label>
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                  >
                    {GEMINI_MODEL_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Gemini API Key (để trống nếu đã cấu hình trong .env.local)
                  </label>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="Đã cấu hình sẵn trong .env.local hoặc dán AIzaSy..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Số câu hỏi
                </label>
                <input
                  type="number"
                  min={3}
                  max={12}
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Custom Glossary (Chống nghe nhầm Anh-Việt)
                </label>
                <input
                  type="text"
                  value={glossary}
                  onChange={(e) => setGlossary(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={isRunning}
              onClick={() => void handleGenerate()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F294A] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#1D5B9B] disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4 text-teal-300" />
              {isRunning ? "Async Worker đang xử lý..." : "Tạo bài kiểm tra bằng AI"}
            </button>

            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            {/* Async Job Status Progress */}
            {job && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between font-semibold text-slate-700">
                  <span>Job ID: {job.id.slice(0, 8)}...</span>
                  <span className="text-teal-700">
                    {job.progress}% • {(job.elapsedMs / 1000).toFixed(1)}s
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-teal-600 transition-all duration-300"
                    style={{ width: `${job.progress}%` }}
                  />
                </div>
                <p className="text-slate-600">{job.detail}</p>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: 3 Tabs (HITL Review, Student Quiz, Raw JSON) */}
        <section className="lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            {/* Tabs header */}
            <div className="flex border-b border-slate-200 bg-slate-50 px-3 pt-3 gap-1">
              <button
                type="button"
                onClick={() => setActiveTab("review")}
                className={`inline-flex items-center gap-1.5 rounded-t-xl px-4 py-2.5 text-xs font-semibold transition ${
                  activeTab === "review"
                    ? "bg-white text-[#0F294A] border border-b-0 border-slate-200"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Edit3 className="h-3.5 w-3.5" />
                1. Giảng viên duyệt (HITL)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("student")}
                className={`inline-flex items-center gap-1.5 rounded-t-xl px-4 py-2.5 text-xs font-semibold transition ${
                  activeTab === "student"
                    ? "bg-white text-[#0F294A] border border-b-0 border-slate-200"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                2. Học viên làm bài (Timestamp)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("json")}
                className={`inline-flex items-center gap-1.5 rounded-t-xl px-4 py-2.5 text-xs font-semibold transition ${
                  activeTab === "json"
                    ? "bg-white text-[#0F294A] border border-b-0 border-slate-200"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                3. Raw JSON (Zod v4)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("cost")}
                className={`inline-flex items-center gap-1.5 rounded-t-xl px-4 py-2.5 text-xs font-semibold transition ${
                  activeTab === "cost"
                    ? "bg-white text-[#0F294A] border border-b-0 border-slate-200"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Coins className="h-3.5 w-3.5" />
                4. Chi phí & Trade-offs
              </button>
            </div>

            <div className="p-5">
              {activeTab === "cost" ? (
                /* TAB 4: DYNAMIC COST & TRADE-OFFS CALCULATOR */
                (() => {
                  const effectiveSeconds =
                    simMinutes !== null
                      ? simMinutes * 60
                      : durationSeconds > 0
                        ? durationSeconds
                        : 300;
                  const rows = buildCostEstimates(effectiveSeconds);
                  const activeMins = (effectiveSeconds / 60).toFixed(1);
                  const vndRate = 25500;

                  return (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs">
                        <div>
                          <p className="font-bold text-[#0F294A]">
                            Ước tính chi phí cho video:{" "}
                            <span className="text-blue-700">{activeMins} phút</span>{" "}
                            {simMinutes === null && durationSeconds > 0
                              ? "(đo trực tiếp từ video đã chọn)"
                              : "(mô phỏng thời lượng)"}
                          </p>
                          <p className="mt-0.5 text-slate-600">
                            Công thức Multimodal 1 FPS ≈ 290 token/giây (258 video + 32 audio) • Tỷ giá 25.500đ/USD
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {durationSeconds > 0 && (
                            <button
                              type="button"
                              onClick={() => setSimMinutes(null)}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border ${
                                simMinutes === null
                                  ? "bg-[#0F294A] text-white border-[#0F294A]"
                                  : "bg-white text-slate-700 border-slate-300"
                              }`}
                            >
                              Video hiện tại
                            </button>
                          )}
                          {[5, 10, 30, 60].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setSimMinutes(m)}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border ${
                                simMinutes === m
                                  ? "bg-teal-600 text-white border-teal-600"
                                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                              }`}
                            >
                              {m} phút
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#0F294A] text-white">
                            <tr>
                              <th className="px-3 py-2.5 font-semibold">Phương án / Model</th>
                              <th className="px-3 py-2.5 font-semibold">Khối lượng xử lý</th>
                              <th className="px-3 py-2.5 font-semibold">Visual Context</th>
                              <th className="px-3 py-2.5 font-semibold text-right">Chi phí / lần sinh</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {rows.map((r) => (
                              <tr
                                key={r.id}
                                className={r.highlight ? "bg-teal-50/70 font-medium" : "bg-white"}
                              >
                                <td className="px-3 py-2.5">
                                  <div className="font-semibold text-slate-900">{r.name}</div>
                                  <div className="text-[11px] text-slate-500">{r.approach}</div>
                                </td>
                                <td className="px-3 py-2.5 text-slate-600">{r.tokensLabel}</td>
                                <td className="px-3 py-2.5 text-slate-700">{r.visualContext}</td>
                                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                  <div className="font-bold text-[#0F294A]">
                                    ~${r.costUsd.toFixed(4)}
                                  </div>
                                  <div className="text-[11px] text-teal-700">
                                    ≈ {Math.max(10, Math.round(r.costUsd * vndRate)).toLocaleString("vi-VN")} đ
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="rounded-xl border border-teal-200 bg-teal-50 p-3.5 text-xs text-teal-950 space-y-1">
                        <p className="font-bold text-teal-900">
                          💡 Bài toán kinh tế: Generate Once, Read Many + Hybrid Routing
                        </p>
                        <p>
                          Mỗi video bài giảng chỉ sinh Quiz <strong>1 lần duy nhất</strong> khi giảng viên tải lên rồi lưu vào Supabase. Với <strong>1.000 học viên</strong> làm bài lại từ DB, chi phí AI chia đều gần như <strong>0 đồng/học viên</strong>!
                        </p>
                        <p className="text-teal-800">
                          • Khóa Kỹ năng mềm / Nói nhiều → chọn <strong>Hướng 1 (Modular)</strong> • Khóa Lập trình / Docker → chọn <strong>Hướng 2 (gemini-3.5-flash-lite)</strong>.
                        </p>
                      </div>
                    </div>
                  );
                })()
              ) : !quiz ? (
                <div className="flex min-h-[420px] flex-col items-center justify-center text-center text-slate-400">
                  <Sparkles className="mb-3 h-10 w-10 text-slate-300" />
                  <p className="text-sm font-semibold text-slate-600">
                    Chưa có bộ câu hỏi nào được tạo
                  </p>
                  <p className="mt-1 max-w-md text-xs">
                    Bấm nút <strong>&quot;Tạo bài kiểm tra bằng AI&quot;</strong> ở cột trái để xem luồng Async Worker (HTTP 202), kết quả Structured JSON, duyệt Human-in-the-Loop và tua timestamp!
                  </p>
                </div>
              ) : activeTab === "review" ? (
                /* TAB 1: HUMAN-IN-THE-LOOP INSTRUCTOR REVIEW */
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-purple-200 bg-purple-50 p-3.5">
                    <div className="text-xs text-purple-900">
                      <strong>Human-in-the-Loop (Trạng thái: {published ? "Đã Publish" : "Bản nháp Draft"}):</strong>{" "}
                      Giảng viên kiểm tra nhanh tại mốc timestamp, sửa chữ nếu cần rồi bấm Publish.
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPublished(true);
                        setActiveTab("student");
                      }}
                      className="rounded-lg bg-purple-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-800"
                    >
                      ✓ Duyệt & Publish cho học viên
                    </button>
                  </div>

                  {quiz.questions.map((q, idx) => {
                    const bloom = BLOOM_LABELS[q.bloom_level];
                    return (
                      <div key={q.id || idx} className="rounded-xl border border-slate-200 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-500">Câu {idx + 1}</span>
                            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${bloom.color}`}>
                              {bloom.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => seekToTimestamp(q.timestamp_seconds)}
                              className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-700 hover:bg-teal-100"
                            >
                              <Clock className="h-3 w-3" /> {formatTimestamp(q.timestamp_seconds)}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteQuestion(idx)}
                            className="text-slate-400 hover:text-red-600"
                            title="Xóa câu này"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <input
                          type="text"
                          value={q.question}
                          onChange={(e) => updateQuestion(idx, { question: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800"
                        />

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {q.options.map((opt, oIdx) => (
                            <div
                              key={oIdx}
                              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                                q.correct_index === oIdx
                                  ? "border-emerald-400 bg-emerald-50"
                                  : "border-slate-200"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`correct-${idx}`}
                                checked={q.correct_index === oIdx}
                                onChange={() => updateQuestion(idx, { correct_index: oIdx })}
                              />
                              <input
                                type="text"
                                value={opt}
                                onChange={(e) => {
                                  const nextOpts = [...q.options];
                                  nextOpts[oIdx] = e.target.value;
                                  updateQuestion(idx, { options: nextOpts });
                                }}
                                className="w-full bg-transparent focus:outline-none"
                              />
                            </div>
                          ))}
                        </div>

                        <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                          <strong>Bằng chứng Grounding:</strong> &ldquo;{q.source_quote}&rdquo;
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : activeTab === "student" ? (
                /* TAB 2: STUDENT QUIZ PLAYER WITH INTERACTIVE TIMESTAMP */
                <div className="space-y-4">
                  <div className="rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700 border border-slate-200">
                    <strong>Tóm tắt bài giảng:</strong> {quiz.lesson_summary}
                  </div>

                  {quiz.questions.map((q, idx) => {
                    const key = q.id || String(idx);
                    const picked = answers[key];
                    const bloom = BLOOM_LABELS[q.bloom_level];
                    return (
                      <div key={key} className="rounded-xl border border-slate-200 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F294A]">
                            Câu {idx + 1} / {quiz.questions.length}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${bloom.color}`}>
                              {bloom.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => seekToTimestamp(q.timestamp_seconds)}
                              className="inline-flex items-center gap-1 rounded-full bg-teal-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-teal-700"
                            >
                              <Clock className="h-3 w-3" /> Xem lại tại {formatTimestamp(q.timestamp_seconds)}
                            </button>
                          </div>
                        </div>

                        <p className="text-sm font-semibold text-slate-900">{q.question}</p>

                        <div className="space-y-2">
                          {q.options.map((opt, oIdx) => {
                            const isPicked = picked === oIdx;
                            const isCorrect = oIdx === q.correct_index;
                            let cls = "border-slate-200 bg-white hover:bg-slate-50";
                            if (submitted) {
                              if (isCorrect) cls = "border-emerald-500 bg-emerald-50 text-emerald-900 font-medium";
                              else if (isPicked) cls = "border-red-400 bg-red-50 text-red-900";
                            } else if (isPicked) {
                              cls = "border-blue-600 bg-blue-50 text-blue-900 font-medium";
                            }

                            return (
                              <button
                                key={oIdx}
                                type="button"
                                disabled={submitted}
                                onClick={() => setAnswers((prev) => ({ ...prev, [key]: oIdx }))}
                                className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${cls}`}
                              >
                                <span>
                                  <strong>{String.fromCharCode(65 + oIdx)}.</strong> {opt}
                                </span>
                                {submitted && isCorrect && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
                                {submitted && isPicked && !isCorrect && <XCircle className="h-4 w-4 text-red-500 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>

                        {submitted && (
                          <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs space-y-1">
                            <p className="text-slate-800">
                              <strong className="text-teal-800">Giải thích:</strong> {q.explanation}
                            </p>
                            <p className="text-slate-500 italic">
                              Dẫn chứng video ({formatTimestamp(q.timestamp_seconds)}): &ldquo;{q.source_quote}&rdquo;
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <div className="flex items-center justify-between pt-2">
                    {submitted ? (
                      <div className="text-sm font-bold text-[#0F294A]">
                        Kết quả: {score} / {quiz.questions.length} câu đúng
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500">
                        Đã chọn {Object.keys(answers).length} / {quiz.questions.length} câu
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (submitted) {
                          setSubmitted(false);
                          setAnswers({});
                        } else {
                          setSubmitted(true);
                        }
                      }}
                      className="rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-teal-700"
                    >
                      {submitted ? "Làm lại bài" : "Nộp bài & Chấm điểm"}
                    </button>
                  </div>
                </div>
              ) : (
                /* TAB 3: RAW STRUCTURED JSON */
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <ShieldCheck className="h-4 w-4 text-emerald-600" />
                      Zod v4 Strict Schema Validation: PASSED (100% parseable)
                    </span>
                    <span className="font-mono">{quiz.questions.length} questions</span>
                  </div>
                  <pre className="max-h-[540px] overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                    {JSON.stringify(quiz, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
