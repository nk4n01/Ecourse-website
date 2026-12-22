import {
  GEMINI_QUIZ_RESPONSE_SCHEMA,
  GeneratedQuizSchema,
  type GeneratedQuiz,
} from "./schemas";

export const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com";

export type PipelineProgressCallback = (stage: string, progress: number, detail: string) => void;

export interface RunMultimodalParams {
  apiKey: string;
  model?: string;
  videoBuffer: Buffer;
  mimeType: string;
  fileName: string;
  questionCount: number;
  glossary?: string;
  durationSeconds?: number;
  onProgress?: PipelineProgressCallback;
}

function buildPedagogicalPrompt(questionCount: number, glossary?: string): string {
  const glossaryBlock = glossary?.trim()
    ? `\nTỪ ĐIỂN THUẬT NGỮ CHUYÊN NGÀNH (giữ đúng chính tả tiếng Anh/kỹ thuật, không phiên âm sai):\n${glossary.trim()}\n`
    : "";

  return `Bạn là chuyên gia thiết kế đề thi sư phạm (Instructional Designer) cho nền tảng học trực tuyến Khai Sáng LMS.
Nhiệm vụ: Quan sát KỸ cả âm thanh lời giảng LẪN hình ảnh trên màn hình (slide, mã nguồn code, sơ đồ) trong video này và tạo đúng ${questionCount} câu hỏi trắc nghiệm chất lượng cao bằng tiếng Việt.

QUY TẮC BẮT BUỘC:
1. PHÂN BỔ THANG ĐO BLOOM:
   - ~30% mức "remember" (Nhớ khái niệm, cú pháp, định nghĩa cốt lõi)
   - ~40% mức "understand" (Hiểu cơ chế, so sánh, giải thích vì sao)
   - ~30% mức "apply" (Vận dụng vào tình huống, đọc hiểu/debug đoạn code xuất hiện trong video)
2. THIẾT KẾ ĐÁP ÁN NHIỄU (Distractor Engineering):
   - Mỗi câu có đúng 4 lựa chọn, độ dài và cấu trúc ngữ pháp tương đương nhau (KHÔNG viết đáp án đúng dài hơn hẳn).
   - 3 đáp án sai phải hợp lý, phản ánh hiểu nhầm phổ biến của người học.
   - TUYỆT ĐỐI KHÔNG dùng "Tất cả các đáp án trên" hay "Không có đáp án nào đúng".
3. CHỐNG ẢO GIÁC (Evidence Grounding):
   - CHỈ hỏi kiến thức thực sự xuất hiện trong video.
   - Bắt buộc điền "timestamp_seconds" (số nguyên giây chính xác) và "source_quote" (trích dẫn nguyên văn lời giảng hoặc code trên màn hình).
   - Trải đều câu hỏi từ đầu đến cuối video, không trùng lặp ý.${glossaryBlock}`;
}

async function uploadToGeminiFileApi(
  apiKey: string,
  videoBuffer: Buffer,
  mimeType: string,
  fileName: string,
): Promise<{ uri: string; name: string }> {
  // Step 1: Start resumable upload session
  const startRes = await fetch(`${GEMINI_API_BASE}/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: {
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(videoBuffer.byteLength),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      file: { display_name: fileName },
    }),
  });

  if (!startRes.ok) {
    const errText = await startRes.text();
    throw new Error(`Gemini File API start lỗi (${startRes.status}): ${errText.slice(0, 300)}`);
  }

  const uploadUrl = startRes.headers.get("x-goog-upload-url");
  if (!uploadUrl) {
    throw new Error("Không nhận được x-goog-upload-url từ Gemini File API.");
  }

  // Step 2: Upload bytes
  const uploadRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(videoBuffer.byteLength),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: new Uint8Array(videoBuffer),
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Gemini File API upload lỗi (${uploadRes.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await uploadRes.json()) as { file?: { uri?: string; name?: string } };
  if (!data.file?.uri || !data.file?.name) {
    throw new Error("Phản hồi Gemini File API thiếu file.uri hoặc file.name.");
  }
  return { uri: data.file.uri, name: data.file.name };
}

async function waitForFileActive(apiKey: string, fileName: string): Promise<void> {
  const maxAttempts = 40;
  for (let i = 0; i < maxAttempts; i++) {
    const res = await fetch(`${GEMINI_API_BASE}/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`);
    if (!res.ok) {
      throw new Error(`Không thể kiểm tra trạng thái video trên Gemini (${res.status}).`);
    }
    const data = (await res.json()) as { state?: string; error?: { message?: string } };
    if (data.state === "ACTIVE") return;
    if (data.state === "FAILED") {
      throw new Error(`Gemini xử lý video thất bại: ${data.error?.message || "Unknown error"}`);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Quá thời gian chờ Gemini xử lý video (timeout).");
}

async function deleteGeminiFile(apiKey: string, fileName: string): Promise<void> {
  try {
    await fetch(`${GEMINI_API_BASE}/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`, {
      method: "DELETE",
    });
  } catch {
    // Best-effort cleanup
  }
}

export async function runNativeMultimodalPipeline(
  params: RunMultimodalParams,
): Promise<GeneratedQuiz> {
  const { apiKey, videoBuffer, mimeType, fileName, questionCount, glossary, durationSeconds, onProgress } =
    params;
  const activeModel = (params.model || DEFAULT_GEMINI_MODEL).trim();

  onProgress?.("uploading", 20, "Đang tải video lên Gemini File API...");
  const uploaded = await uploadToGeminiFileApi(apiKey, videoBuffer, mimeType, fileName);

  try {
    onProgress?.("processing_video", 45, "Gemini đang tách khung hình (1 FPS) & đồng bộ luồng âm thanh...");
    await waitForFileActive(apiKey, uploaded.name);

    onProgress?.("generating_quiz", 70, `Đang gọi ${activeModel} với Bloom Prompt + Strict JSON Schema...`);
    const genRes = await fetch(
      `${GEMINI_API_BASE}/v1beta/models/${encodeURIComponent(activeModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { file_data: { mime_type: mimeType, file_uri: uploaded.uri } },
                { text: buildPedagogicalPrompt(questionCount, glossary) },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: "application/json",
            responseSchema: GEMINI_QUIZ_RESPONSE_SCHEMA,
          },
        }),
      },
    );

    if (!genRes.ok) {
      const errText = await genRes.text();
      throw new Error(`Gemini generateContent lỗi (${genRes.status}): ${errText.slice(0, 350)}`);
    }

    const genData = (await genRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawJsonText = genData.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJsonText) {
      throw new Error("Gemini không trả về nội dung JSON.");
    }

    onProgress?.("validating_schema", 90, "Đang kiểm định Structured Output bằng Zod v4 & Grounding...");
    const parsedJson: unknown = JSON.parse(rawJsonText);
    const validated = GeneratedQuizSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new Error(`Zod v4 validation thất bại: ${validated.error.issues[0]?.message}`);
    }

    // Quality Gate: clamp timestamp inside [0, durationSeconds] & assign stable IDs
    const cleanedQuestions = validated.data.questions.map((q, idx) => ({
      ...q,
      id: q.id || `q-${idx + 1}`,
      timestamp_seconds:
        typeof durationSeconds === "number" && durationSeconds > 0
          ? Math.min(q.timestamp_seconds, Math.floor(durationSeconds))
          : q.timestamp_seconds,
    }));

    return {
      lesson_summary: validated.data.lesson_summary,
      questions: cleanedQuestions,
    };
  } finally {
    await deleteGeminiFile(apiKey, uploaded.name);
  }
}
