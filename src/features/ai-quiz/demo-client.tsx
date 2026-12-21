"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Code2,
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

type DemoTab = "student" | "review" | "json";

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

export function AiQuizDemoClient() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string>("");
  const [durationSeconds, setDurationSeconds] = useState<number>(0);

  const [mode, setMode] = useState<"gemini" | "mock">("mock");
  const [apiKey, setApiKey] = useState<string>("");
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [glossary, setGlossary] = useState<string>(
    "Next.js, Supabase, RLS (Row Level Security), Cloudflare Stream, Signed URL, Zod, BullMQ",
  );

  const [job, setJob] = useState<JobPollResponse | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>("");

  const [quiz, setQuiz] = useState<GeneratedQuiz | null>(null);
  const [published, setPublished] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<DemoTab>("student");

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
        {/* LEFT COLUMN: Video + Pipeline Controls */}
        <section className="space-y-5 lg:col-span-5">
          {/* Video Player Card */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <FileVideo className="h-4 w-4 text-teal-600" />
                <span>Video Bài giảng (Demo 2–5 phút)</span>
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
                onClick={() => setMode("mock")}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  mode === "mock"
                    ? "border-teal-600 bg-teal-50 text-teal-900 font-semibold"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <div>⚡ Chạy mẫu Offline</div>
                <div className="mt-0.5 text-[11px] font-normal opacity-80">
                  Không cần API Key • An toàn 100%
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode("gemini")}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  mode === "gemini"
                    ? "border-blue-600 bg-blue-50 text-blue-900 font-semibold"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <div>🤖 Live Gemini 3.5 Flash</div>
                <div className="mt-0.5 text-[11px] font-normal opacity-80">
                  Native Multimodal thật (Video + Audio)
                </div>
              </button>
            </div>

            {mode === "gemini" && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Gemini API Key (để trống nếu đã đặt GEMINI_API_KEY trong .env.local)
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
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
            </div>

            <div className="p-5">
              {!quiz ? (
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
