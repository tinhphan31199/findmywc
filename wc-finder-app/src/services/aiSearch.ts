// Luồng AI Search (spec §3.4): câu hỏi -> Gemini Nano on-device -> JSON ->
// validate -> gửi tiêu chí (không kèm tọa độ do model sinh) xuống BE.
// Không có bước trung gian nào gọi Gemini Cloud.
import type { NearbyResponse } from "../types";
import {
  buildWcSearchPrompt,
  detectUserTone,
  fallbackAiReply,
  parseAiCriteria,
  type AiCriteria,
} from "../utils/aiQuery";
import { DeviceAIError, generateDeviceAIContent } from "./DeviceAIService";
import { toiletApi } from "./toilets";

export interface DevicePosition {
  latitude: number;
  longitude: number;
}

export type AiSearchFailure = {
  ok: false;
  stage: "location" | "inference" | "parse" | "network";
  message: string;
  /** true => phải kiểm tra lại trạng thái model, có thể phải khoá AI Search. */
  modelIssue: boolean;
  reply?: string;
};

export type AiSearchSuccess = {
  ok: true;
  criteria: AiCriteria;
  /** Key model tự thêm (thường là latitude/longitude) đã bị loại. */
  ignored: string[];
  /** Tiêu chí backend đã điều chỉnh hoặc bỏ qua (`ignored` của /ai-search). */
  serverIgnored: string[];
  reply?: string;
  urgent: boolean;
  answer: string;
  result: NearbyResponse;
};

export type AiSearchOutcome = AiSearchSuccess | AiSearchFailure;

export async function runAiWcSearch(
  question: string,
  origin: DevicePosition | null,
  currentLocation?: DevicePosition | null,
): Promise<AiSearchOutcome> {
  if (!origin) {
    return {
      ok: false,
      stage: "location",
      message: "Flushy cần vị trí của bạn để tìm WC. Hãy bật định vị rồi thử lại.",
      modelIssue: false,
    };
  }
  const tone = detectUserTone(question);
  let answer = "";
  try {
    answer = await generateDeviceAIContent(buildWcSearchPrompt(question));
  } catch (error) {
    const message =
      error instanceof DeviceAIError
        ? error.message
        : "Không chạy được AI trên thiết bị, thử lại nhé.";
    return { ok: false, stage: "inference", message, modelIssue: true };
  }

  const parsed = parseAiCriteria(answer);
  let criteria: AiCriteria;
  let ignored: string[];
  let urgent = tone.urgent;
  let reply: string | undefined;

  if (!parsed.ok) {
    // Câu cảm thán/gấp mà Nano trả chữ thường thay vì JSON vẫn phải tìm được
    // WC gần nhất kèm lời đáp, thay vì chặn người dùng ở màn báo lỗi parse.
    if (!tone.urgent && !tone.exclamatory) {
      return { ok: false, stage: "parse", message: parsed.message, modelIssue: false };
    }
    criteria = { facilities: [], sortBy: "distance" };
    ignored = [];
    reply = fallbackAiReply(tone);
  } else {
    urgent = parsed.urgent || tone.urgent;
    const wantsNearest = urgent || tone.exclamatory;
    criteria = wantsNearest
      ? { ...parsed.criteria, sortBy: "distance" }
      : parsed.criteria;
    ignored = parsed.ignored;
    reply =
      parsed.reply ??
      fallbackAiReply({
        urgent,
        exclamatory: tone.exclamatory,
      });
  }

  try {
    const result = await toiletApi.aiSearch(
      criteria,
      origin,
      20,
      currentLocation ?? null,
    );
    return {
      ok: true,
      criteria,
      ignored,
      serverIgnored: result.ignored ?? [],
      urgent,
      ...(reply ? { reply } : {}),
      answer,
      result,
    };
  } catch (error) {
    return {
      ok: false,
      stage: "network",
      message:
        error instanceof Error && error.message
          ? error.message
          : "Không tải được kết quả tìm kiếm, thử lại nhé.",
      modelIssue: false,
      ...(reply ? { reply } : {}),
    };
  }
}
