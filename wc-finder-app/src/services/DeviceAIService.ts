// DeviceAIService — cầu nối sang Expo Module `DeviceAI` (ML Kit GenAI Prompt
// API / Gemini Nano). Spec §5.
//
// Nguyên tắc bắt buộc (spec §2, §8): chỉ dùng model on-device. Không có đường
// nào gọi Gemini Cloud ở đây và cũng không được thêm fallback cloud khi thiết
// bị không sẵn sàng — trạng thái ngoài READY phải khoá AI Search.
import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

export type DeviceAIStatus =
  | "CHECKING"
  | "READY"
  | "NOT_READY"
  | "NOT_SUPPORTED"
  | "ERROR";

export interface DeviceAIAvailability {
  supported: boolean;
  available: boolean;
  status: DeviceAIStatus;
  message: string;
}

export const NOT_READY_MESSAGE =
  "Thiết bị của bạn hiện chưa hỗ trợ Gemini Nano hoặc model AI chưa sẵn sàng. Bạn chưa thể sử dụng tính năng tìm kiếm bằng AI.";

/** Gemini Nano có thể chậm ở thiết bị yếu; quá hạn thì coi như lỗi inference. */
const INFERENCE_TIMEOUT_MS = 45_000;

export const DeviceAIErrorCodes = {
  module: "E_DEVICE_AI_MODULE",
  timeout: "E_DEVICE_AI_TIMEOUT",
  notReady: "E_DEVICE_AI_NOT_READY",
  unavailable: "E_DEVICE_AI_UNAVAILABLE",
  unsupported: "E_DEVICE_AI_UNSUPPORTED",
  inference: "E_DEVICE_AI_INFERENCE_FAILED",
} as const;

export class DeviceAIError extends Error {
  readonly code: string;

  /** true khi cần kiểm tra lại trạng thái model trước khi thử lại (spec §6). */
  readonly modelIssue: boolean;

  constructor(code: string, message: string, modelIssue = true) {
    super(message);
    this.name = "DeviceAIError";
    this.code = code;
    this.modelIssue = modelIssue;
  }
}

interface NativeAvailability {
  supported?: boolean;
  available?: boolean;
  status?: string;
  message?: string;
}

interface NativeDeviceAI {
  checkAvailability(): Promise<NativeAvailability>;
  recheckAvailability(): Promise<NativeAvailability>;
  generateContent(prompt: string): Promise<{ text?: string }>;
}

const MODULE_NAME = "DeviceAI";

let nativeModule: NativeDeviceAI | null | undefined;

function getNativeModule(): NativeDeviceAI | null {
  if (nativeModule !== undefined) return nativeModule;
  if (Platform.OS !== "android") {
    nativeModule = null;
    return nativeModule;
  }
  try {
    nativeModule = requireNativeModule<NativeDeviceAI>(MODULE_NAME);
  } catch {
    // Module chưa được build vào APK (OTA, iOS, bản cũ) -> coi như không hỗ trợ.
    nativeModule = null;
  }
  return nativeModule;
}

function normalize(raw: NativeAvailability | undefined): DeviceAIAvailability {
  const status = toStatus(raw?.status);
  const message =
    (raw?.message ?? "").trim() ||
    (status === "READY" ? "Gemini Nano sẵn sàng trên thiết bị." : NOT_READY_MESSAGE);
  const available = status === "READY";
  return {
    status,
    available,
    // UNAVAILABLE có thể chỉ là AICore chưa kịp tải cấu hình (spec §7) nên
    // không khẳng định phần cứng; `supported` chỉ bật khi SDK trả về rõ.
    supported: typeof raw?.supported === "boolean" ? raw.supported : status === "READY",
    message,
  };
}

function toStatus(value: string | undefined): DeviceAIStatus {
  switch (value) {
    case "READY":
    case "NOT_READY":
    case "NOT_SUPPORTED":
    case "ERROR":
      return value;
    default:
      return "ERROR";
  }
}

/**
 * Kiểm tra Gemini Nano. Không bao giờ throw: mọi lỗi trả về trạng thái để UI
 * khoá tính năng (spec §3.2).
 */
export async function checkDeviceAI(
  recheck = false,
): Promise<DeviceAIAvailability> {
  const native = getNativeModule();
  if (!native) {
    return {
      supported: false,
      available: false,
      status: "NOT_SUPPORTED",
      message:
        Platform.OS === "android"
          ? NOT_READY_MESSAGE
          : "AI On-device chưa được hỗ trợ trên nền tảng này.",
    };
  }
  try {
    const raw = recheck
      ? await native.recheckAvailability()
      : await native.checkAvailability();
    return normalize(raw);
  } catch (error) {
    return {
      supported: false,
      available: false,
      status: "ERROR",
      message:
        error instanceof Error && error.message
          ? error.message
          : NOT_READY_MESSAGE,
    };
  }
}

/** Gửi prompt cho Gemini Nano trên thiết bị. Lỗi => DeviceAIError để recheck. */
export async function generateDeviceAIContent(prompt: string): Promise<string> {
  const native = getNativeModule();
  if (!native) {
    throw new DeviceAIError(
      DeviceAIErrorCodes.module,
      Platform.OS === "android"
        ? NOT_READY_MESSAGE
        : "AI On-device chưa được hỗ trợ trên nền tảng này.",
    );
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const pending = native.generateContent(prompt);
    const guarded = new Promise<{ text?: string }>((resolve, reject) => {
      timeout = setTimeout(
        () => reject(new DeviceAIError(DeviceAIErrorCodes.timeout, "Gemini Nano không phản hồi, thử lại sau nhé.")),
        INFERENCE_TIMEOUT_MS,
      );
      pending.then(
        (value) => {
          if (timeout) clearTimeout(timeout);
          resolve(value);
        },
        (error: unknown) => {
          if (timeout) clearTimeout(timeout);
          reject(asDeviceAIError(error));
        },
      );
    });
    const result = await guarded;
    const text = (result?.text ?? "").trim();
    if (!text) {
      throw new DeviceAIError(
        DeviceAIErrorCodes.inference,
        "Gemini Nano không trả về kết quả, thử lại nhé.",
      );
    }
    return text;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function asDeviceAIError(error: unknown): DeviceAIError {
  if (error instanceof DeviceAIError) return error;
  const code =
    typeof (error as { code?: unknown })?.code === "string"
      ? ((error as { code: string }).code)
      : DeviceAIErrorCodes.inference;
  const message =
    error instanceof Error && error.message ? error.message : NOT_READY_MESSAGE;
  return new DeviceAIError(code, message);
}
