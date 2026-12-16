import { describe, expect, it } from "vitest";
import {
  computeSeekTime,
  DEMO_SAMPLE_QUIZ,
  formatTimestamp,
  GeneratedQuizSchema,
} from "./schemas";

describe("AI Video Quiz schemas & helpers", () => {
  it("validates DEMO_SAMPLE_QUIZ strictly with Zod v4", () => {
    const parsed = GeneratedQuizSchema.safeParse(DEMO_SAMPLE_QUIZ);
    expect(parsed.success).toBe(true);
  });

  it("rejects malformed quiz missing source_quote or wrong option count", () => {
    const bad = {
      lesson_summary: "Tóm tắt ngắn gọn bài học",
      questions: [
        {
          question: "Câu hỏi không đủ đáp án?",
          options: ["A", "B"],
          correct_index: 0,
          bloom_level: "remember",
          explanation: "Giải thích đủ dài cho kiểm thử",
          timestamp_seconds: 10,
          source_quote: "",
        },
      ],
    };
    expect(GeneratedQuizSchema.safeParse(bad).success).toBe(false);
  });

  it("computes seek time with -5s buffer and clamps at 0", () => {
    expect(computeSeekTime(134)).toBe(129);
    expect(computeSeekTime(3)).toBe(0);
    expect(formatTimestamp(134)).toBe("02:14");
  });
});
