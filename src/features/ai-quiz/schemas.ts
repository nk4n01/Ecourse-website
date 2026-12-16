import { z } from "zod";

export const BloomLevelSchema = z.enum(["remember", "understand", "apply"]);
export type BloomLevel = z.infer<typeof BloomLevelSchema>;

export const QuizQuestionSchema = z.object({
  id: z.string().min(1).optional(),
  question: z.string().min(10, "Câu hỏi quá ngắn"),
  options: z.array(z.string().min(1)).length(4, "Phải có đúng 4 đáp án"),
  correct_index: z.number().int().min(0).max(3),
  bloom_level: BloomLevelSchema,
  explanation: z.string().min(10, "Cần có giải thích đáp án"),
  timestamp_seconds: z.number().int().min(0),
  source_quote: z.string().min(5, "Cần có trích dẫn gốc từ video"),
});

export type QuizQuestion = z.infer<typeof QuizQuestionSchema>;

export const GeneratedQuizSchema = z.object({
  lesson_summary: z.string().min(10),
  questions: z.array(QuizQuestionSchema).min(1).max(20),
});

export type GeneratedQuiz = z.infer<typeof GeneratedQuizSchema>;

/**
 * JSON Schema (OpenAPI 3.0 subset) dùng cho Gemini Structured Outputs (Constrained Decoding)
 */
export const GEMINI_QUIZ_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    lesson_summary: {
      type: "STRING",
      description: "Tóm tắt ngắn gọn nội dung chính của video bài giảng bằng tiếng Việt (1-2 câu).",
    },
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          question: {
            type: "STRING",
            description: "Nội dung câu hỏi trắc nghiệm rõ ràng bằng tiếng Việt.",
          },
          options: {
            type: "ARRAY",
            items: { type: "STRING" },
            description: "Đúng 4 lựa chọn có độ dài và cấu trúc tương đương nhau.",
          },
          correct_index: {
            type: "INTEGER",
            description: "Chỉ số đáp án đúng từ 0 đến 3.",
          },
          bloom_level: {
            type: "STRING",
            enum: ["remember", "understand", "apply"],
            description: "Mức độ nhận thức theo thang đo Bloom.",
          },
          explanation: {
            type: "STRING",
            description: "Giải thích rõ ràng vì sao đáp án đúng và các phương án nhiễu sai.",
          },
          timestamp_seconds: {
            type: "INTEGER",
            description: "Mốc thời gian (tính bằng giây) xuất hiện kiến thức trong video.",
          },
          source_quote: {
            type: "STRING",
            description: "Trích dẫn nguyên văn câu giảng viên nói hoặc nội dung slide/code làm căn cứ.",
          },
        },
        required: [
          "question",
          "options",
          "correct_index",
          "bloom_level",
          "explanation",
          "timestamp_seconds",
          "source_quote",
        ],
      },
    },
  },
  required: ["lesson_summary", "questions"],
} as const;

export function formatTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Lùi buffer 5 giây để học viên nghe trọn câu mở đầu thay vì bị cắt cụt âm thanh
 */
export function computeSeekTime(timestampSeconds: number, bufferSeconds = 5): number {
  return Math.max(0, Math.floor(timestampSeconds) - bufferSeconds);
}

export const BLOOM_LABELS: Record<BloomLevel, { label: string; color: string }> = {
  remember: { label: "Nhớ (Remember)", color: "bg-blue-100 text-blue-800 border-blue-200" },
  understand: { label: "Hiểu (Understand)", color: "bg-teal-100 text-teal-800 border-teal-200" },
  apply: { label: "Vận dụng (Apply)", color: "bg-purple-100 text-purple-800 border-purple-200" },
};

/**
 * Dữ liệu mẫu chuẩn Zod v4 để chạy Offline Demo (đảm bảo không bao giờ lỗi khi thuyết trình)
 */
export const DEMO_SAMPLE_QUIZ: GeneratedQuiz = {
  lesson_summary:
    "Bài giảng hướng dẫn cách bảo vệ video học trực tuyến bằng Cloudflare Stream Signed URL kết hợp kiến trúc xử lý bất đồng bộ (Async Queue) khi sinh bài kiểm tra bằng AI.",
  questions: [
    {
      id: "q-1",
      question: "Trong kiến trúc Modular Pipeline (Hướng 1), công cụ FFmpeg được dùng ở bước đầu tiên để làm gì?",
      options: [
        "Tăng độ phân giải video lên 4K trước khi đưa vào mô hình AI",
        "Tách riêng luồng âm thanh (16kHz Mono) để giảm >90% dung lượng gửi sang Speech-to-Text",
        "Tự động dịch toàn bộ phụ đề tiếng Việt sang tiếng Anh",
        "Mã hóa video bằng khóa ký Signed URL của Cloudflare Stream",
      ],
      correct_index: 1,
      bloom_level: "remember",
      explanation:
        "FFmpeg tách riêng audio 16kHz Mono giúp giảm mạnh băng thông và chi phí trước khi đưa qua Whisper/Deepgram.",
      timestamp_seconds: 28,
      source_quote: "Bước đầu tiên ta dùng FFmpeg tách audio 16kHz mono để giảm hơn 90% dung lượng tải lên.",
    },
    {
      id: "q-2",
      question: "Vì sao API tạo Quiz AI nên trả về HTTP 202 Accepted ngay lập tức thay vì chờ AI chạy xong rồi trả 200 OK?",
      options: [
        "Vì trình duyệt không hỗ trợ nhận dữ liệu JSON lớn trong mã trạng thái 200 OK",
        "Vì xử lý video dài mất 1–5 phút, dễ vượt giới hạn timeout của máy chủ web/serverless",
        "Vì chuẩn REST bắt buộc mọi API sử dụng trí tuệ nhân tạo phải trả mã 202",
        "Vì Supabase chỉ cho phép ghi dữ liệu khi nhận được mã phản hồi 202 Accepted",
      ],
      correct_index: 1,
      bloom_level: "understand",
      explanation:
        "Tách tiến trình nặng sang Message Queue + Background Worker giúp API phản hồi trong <200ms, tránh timeout và hỗ trợ Retry tự động.",
      timestamp_seconds: 85,
      source_quote: "Xử lý video mất từ 1 đến 5 phút nên API phải trả ngay 202 Accepted kèm job_id để tránh timeout.",
    },
    {
      id: "q-3",
      question: "Khi một câu hỏi có timestamp_seconds = 134 nhưng giảng viên thường chốt ý ở cuối câu, trình phát video nên tua về giây nào khi học viên bấm xem lại?",
      options: [
        "Tua đúng về giây thứ 134 và tạm dừng video",
        "Tua tiến lên giây thứ 139 để bỏ qua phần giải thích dài",
        "Tua lùi 5 giây buffer về giây thứ 129 (max(0, 134 - 5)) để nghe trọn ngữ cảnh",
        "Tua về giây thứ 0 để học viên xem lại toàn bộ bài giảng từ đầu",
      ],
      correct_index: 2,
      bloom_level: "apply",
      explanation:
        "Áp dụng Seek Buffer lùi 5 giây khắc phục hiện tượng lệch timestamp (timestamp drift) từ 3–8 giây của AI, giúp học viên nghe trọn câu mở đầu.",
      timestamp_seconds: 134,
      source_quote: "Khi học viên bấm vào mốc thời gian, ta áp dụng buffer lùi 5 giây theo công thức max(0, ts - 5).",
    },
    {
      id: "q-4",
      question: "Trường source_quote trong JSON Schema của AI Quiz Generator đóng vai trò kỹ thuật chính nào?",
      options: [
        "Làm đẹp giao diện hiển thị câu hỏi cho học viên",
        "Ép mô hình trích dẫn bằng chứng thật trong video (Evidence Grounding) để chống ảo giác",
        "Giảm số lượng token tiêu thụ khi gọi Gemini API",
        "Thay thế hoàn toàn bước kiểm tra kiểu dữ liệu bằng Zod v4",
      ],
      correct_index: 1,
      bloom_level: "understand",
      explanation:
        "Bắt buộc LLM trích dẫn câu nói hoặc đoạn code gốc trước khi kết luận đáp án giúp hạn chế tối đa tình trạng AI tự bịa kiến thức ngoài bài giảng.",
      timestamp_seconds: 175,
      source_quote: "Trường source_quote buộc AI phải trích nguyên văn lời giảng hoặc code trên slide để chống hallucination.",
    },
  ],
};
