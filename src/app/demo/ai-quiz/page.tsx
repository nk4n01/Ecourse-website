import type { Metadata } from "next";
import { AiQuizDemoClient } from "@/features/ai-quiz/demo-client";

export const metadata: Metadata = {
  title: "Demo AI Video → Quiz | Seminar Nhóm 12 — Khai Sáng LMS",
  description:
    "Demo trực tiếp kiến trúc Native Multimodal + Structured Output (Zod v4) + Async Queue + Interactive Timestamp.",
};

export default function AiQuizDemoPage() {
  return <AiQuizDemoClient />;
}
