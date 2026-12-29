// Tìm kiếm bằng giọng nói — Android SpeechRecognizer qua Expo Module `DeviceAI`.
// Không lưu/không upload bản ghi âm trong app: chỉ nhận câu đã chuyển thành
// chữ rồi điền vào ô hỏi của AI Search.
import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";
import { ensureMicrophonePermission } from "../utils/permissions";

export const VOICE_LANGUAGE = "vi-VN";

const VOICE_TIMEOUT_MS = 15_000;

export type VoiceFailureReason =
  | "unsupported"
  | "permission"
  | "cancelled"
  | "no_match"
  | "timeout"
  | "network"
  | "busy"
  | "language"
  | "error";

export type VoiceSearchResult =
  | { ok: true; text: string }
  | { ok: false; reason: VoiceFailureReason; message: string };

interface NativeVoiceAI {
  startVoiceRecognition(languageTag: string): Promise<{ text?: string }>;
  stopVoiceRecognition(): Promise<void>;
  cancelVoiceRecognition(): Promise<void>;
}

const MODULE_NAME = "DeviceAI";

let nativeVoice: NativeVoiceAI | null | undefined;
let requestToken = 0;

function getNativeVoiceModule(): NativeVoiceAI | null {
  if (nativeVoice !== undefined) return nativeVoice;
  if (Platform.OS !== "android") {
    nativeVoice = null;
    return nativeVoice;
  }
  try {
    const mod = requireNativeModule<Partial<NativeVoiceAI>>(MODULE_NAME);
    nativeVoice =
      typeof mod.startVoiceRecognition === "function"
        ? (mod as NativeVoiceAI)
        : null;
  } catch {
    // Module chưa được build vào APK (OTA, iOS, bản cũ) -> ẩn nút micro.
    nativeVoice = null;
  }
  return nativeVoice;
}

function invokeQuietly(call: () => unknown) {
  try {
    const value = call();
    if (value && typeof (value as Promise<unknown>).catch === "function") {
      void (value as Promise<unknown>).catch(() => {});
    }
  } catch {
    // Dừng/hủy recognizer chỉ để nhả micro; lỗi không ảnh hưởng UI.
  }
}

export function isVoiceSearchAvailable(): boolean {
  return getNativeVoiceModule() != null;
}

/** Dừng nghe và nhận kết quả đã nói (người dùng chạm nút lần nữa). */
export function stopVoiceSearch(): void {
  const native = getNativeVoiceModule();
  if (native) invokeQuietly(() => native.stopVoiceRecognition());
}

/** Hủy phiên nghe hiện tại (đóng sheet, đổi trạng thái AI, bắt đầu tìm). */
export function cancelVoiceSearch(): void {
  requestToken += 1;
  const native = getNativeVoiceModule();
  if (native) invokeQuietly(() => native.cancelVoiceRecognition());
}

function fromError(error: unknown): VoiceSearchResult {
  const rawCode = (error as { code?: unknown } | null)?.code;
  const code = typeof rawCode === "string" ? rawCode : "";
  const rawMessage =
    error instanceof Error && error.message ? error.message.trim() : "";
  const message = rawMessage || "Không nhận diện được giọng nói, thử lại nhé.";
  switch (code) {
    case "E_VOICE_PERMISSION":
      return { ok: false, reason: "permission", message };
    case "E_VOICE_CANCELLED":
      return { ok: false, reason: "cancelled", message };
    case "E_VOICE_UNAVAILABLE":
      return { ok: false, reason: "unsupported", message };
    case "E_VOICE_NO_MATCH":
      return { ok: false, reason: "no_match", message };
    case "E_VOICE_TIMEOUT":
      return { ok: false, reason: "timeout", message };
    case "E_VOICE_NETWORK":
      return { ok: false, reason: "network", message };
    case "E_VOICE_BUSY":
      return { ok: false, reason: "busy", message };
    case "E_VOICE_LANGUAGE":
      return { ok: false, reason: "language", message };
    default:
      return { ok: false, reason: "error", message };
  }
}

export async function startVoiceSearch(): Promise<VoiceSearchResult> {
  const native = getNativeVoiceModule();
  if (!native) {
    return {
      ok: false,
      reason: "unsupported",
      message: "Thiết bị này chưa hỗ trợ tìm kiếm bằng giọng nói.",
    };
  }

  const token = ++requestToken;
  const granted = await ensureMicrophonePermission();
  if (token !== requestToken) {
    return { ok: false, reason: "cancelled", message: "Đã dừng nghe giọng nói." };
  }
  if (!granted) {
    return {
      ok: false,
      reason: "permission",
      message: "Flushy cần quyền micro để nghe câu hỏi của bạn.",
    };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const raw = await new Promise<{ text?: string } | null>((resolve, reject) => {
      timer = setTimeout(() => {
        invokeQuietly(() => native.cancelVoiceRecognition());
        resolve(null);
      }, VOICE_TIMEOUT_MS);
      native.startVoiceRecognition(VOICE_LANGUAGE).then(
        (value) => resolve(value),
        (error: unknown) => reject(error),
      );
    });
    if (raw === null) {
      return {
        ok: false,
        reason: "timeout",
        message: "Mình chưa nghe thấy giọng nói. Chạm micro và thử lại nhé.",
      };
    }
    const text = (raw.text ?? "").trim();
    if (!text) {
      return {
        ok: false,
        reason: "no_match",
        message: "Không nghe rõ, bạn thử nói lại nhé.",
      };
    }
    return { ok: true, text };
  } catch (error) {
    return fromError(error);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
