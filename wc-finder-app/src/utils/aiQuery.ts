// Logic thuần cho AI Search (không import react-native/expo) để test được bằng
// node --test. Spec §3.4: Gemini Nano chỉ được phân tích câu chữ, tọa độ luôn
// lấy từ vị trí thật người dùng cấp quyền — nên mọi latitude/longitude trong
// JSON của model bị loại ngay tại đây, và backend cũng bỏ lượt thứ hai.

export type AiSortBy = "distance" | "smart" | "rating";

export interface AiCriteria {
  isFree?: boolean;
  openNow?: boolean;
  wheelchair?: boolean;
  radius?: number;
  facilities: string[];
  toiletType?: string;
  query?: string;
  sortBy: AiSortBy;
}

export interface AiParseFailure {
  ok: false;
  reason: "empty" | "json" | "shape";
  message: string;
}

export interface AiParseSuccess {
  ok: true;
  criteria: AiCriteria;
  /** Key model sinh ra nhưng bị loại (vd tự bịa tọa độ). */
  ignored: string[];
  /** Lời đáp ngắn cho câu gấp/cảm thán/giao tiếp; không có thì UI không hiện. */
  reply?: string;
  /** Người dùng hỏi gấp hoặc cần ưu tiên WC gần nhất. */
  urgent: boolean;
}

export interface AiUserTone {
  urgent: boolean;
  exclamatory: boolean;
}

export type AiParseResult = AiParseSuccess | AiParseFailure;

export const RADIUS_MIN = 100;
export const RADIUS_MAX = 10_000;
export const RADIUS_DEFAULT = 2_000;

/** Nano yếu hơn cloud: câu hỏi dài dễ lạc định dạng, giữ ngắn để dễ parse. */
export const AI_QUERY_MAX = 100;
export const AI_REPLY_MAX = 180;

export const AI_SEARCH_EXAMPLES = [
  "WC sạch miễn phí gần đây",
  "nhà vệ sinh công cộng đang mở",
  "WC có chỗ cho xe lăn",
  "nhà vệ sinh trong trung tâm thương mại",
];

const DROP_KEYS = ["latitude", "longitude", "lat", "lng", "lon"];
const SORTS: AiSortBy[] = ["distance", "smart", "rating"];
// Khớp enum ToiletType của backend: giá trị lạ sẽ bị backend bỏ và báo ignored,
// nếu client vẫn giữ thì chip tiêu chí sẽ hiện bộ lọc chưa hề được áp dụng.
const TOILET_TYPES = new Set([
  "PUBLIC",
  "MALL",
  "RESTAURANT",
  "CAFE",
  "CONVENIENCE_STORE",
  "GAS_STATION",
  "TRANSPORT",
  "PARK",
  "HOSPITAL",
  "OTHER",
]);
const MAX_FACILITIES = 6;
const MAX_QUERY = AI_QUERY_MAX;
// Nano hay trả "công cộng"/"public" trong facilities; thực chất là toiletType PUBLIC.
const PUBLIC_TYPE_TOKENS = new Set([
  "public",
  "cong cong",
  "công cộng",
  "nha ve sinh cong cong",
  "nhà vệ sinh công cộng",
]);
const IGNORED_LABELS: Record<string, string> = {
  radius: "bán kính",
  sortBy: "cách sắp xếp",
  toiletType: "loại WC",
  facilities: "tiêu chí phụ khác",
};

const RULES = [
  "Bạn phân tích yêu cầu tìm nhà vệ sinh (WC) tại Việt Nam.",
  "Chỉ trả về một object JSON hợp lệ, không giải thích, không markdown.",
  "Key được phép: isFree (boolean), openNow (boolean), wheelchair (boolean),",
  "radius (số mét, 100-10000), facilities (mảng từ khoá viết thường),",
  "toiletType (VD PUBLIC, MALL, GAS_STATION), query (tên địa danh hoặc phường xã),",
  "sortBy (distance | smart | rating), urgent (boolean), reply (chuỗi ngắn tiếng Việt).",
  "Chỉ thêm isFree/openNow/wheelchair khi người dùng thực sự yêu cầu (giá trị true);",
  "không cần thì bỏ hẳn key, không đặt false.",
  "KHÔNG tự tạo latitude hay longitude. Tìm quanh vị trí hiện tại của người dùng.",
  "Nếu người dùng gấp gáp, hoảng hoặc dùng câu cảm thán (gấp quá, cứu, trời ơi, nhanh lên...),",
  "đặt urgent=true, sortBy=distance và viết reply ngắn trấn an (tối đa 180 ký tự).",
  "Nếu người dùng chào, cảm ơn hoặc cảm thán ngoài yêu cầu tìm WC, trả lời ngắn trong reply;",
  "vẫn điền tiêu chí tìm WC nếu có. Câu tìm kiếm thông thường thì để reply rỗng.",
  "Không bịa tên WC hay số lượng trong reply. Không chắc thì bỏ key, đừng đoán.",
];

export function buildWcSearchPrompt(text: string): string {
  const clean = text.replace(/[\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim();
  return `${RULES.join("\n")}\n\nYêu cầu của người dùng: "${clean.slice(0, MAX_QUERY)}"\nJSON:`;
}

function readReply(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const clean = value.replace(/[\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, AI_REPLY_MAX) : undefined;
}

/** Bỏ dấu tiếng Việt để bắt ổn định cả câu gõ không dấu. */
function normalizeForTone(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

const URGENT_PATTERN =
  /\b(gap|khan cap|nhanh len|nhanh nao|tim ngay|tim lien|tim gap|ngay lap tuc|cuu|cuu voi|sap te|khong nhin duoc|khong chiu duoc|hurry|emergency|help me)\b/;
const EXCLAMATION_PATTERN =
  /\b(troi oi|troi dat oi|oi gioi oi|oi troi|o la|chao oi|chet roi|het cuu|toang roi|toang|huhu|hu hu|hic|wow|dang oi)\b/;

export function detectUserTone(text: string): AiUserTone {
  const clean = text.replace(/[\u0000-\u001F]/g, " ").trim();
  const normalized = normalizeForTone(clean);
  return {
    urgent: URGENT_PATTERN.test(normalized),
    exclamatory: /!/.test(clean) || EXCLAMATION_PATTERN.test(normalized),
  };
}

export function fallbackAiReply(tone: AiUserTone): string | undefined {
  if (tone.urgent) {
    return tone.exclamatory
      ? "Mình hiểu bạn đang gấp! Đã ưu tiên tìm WC gần vị trí của bạn nhất."
      : "Bạn bình tĩnh nhé — mình đã ưu tiên các WC gần vị trí của bạn nhất.";
  }
  if (tone.exclamatory) {
    return "Mình nghe đây! Đã ưu tiên các WC gần vị trí của bạn nhất.";
  }
  return undefined;
}

function readBool(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1 ? true : value === 0 ? false : undefined;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (["true", "1", "yes", "co", "có"].includes(v)) return true;
    if (["false", "0", "no", "khong", "không"].includes(v)) return false;
  }
  return undefined;
}

function readRadius(value: unknown): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  if (typeof value === "string" && !value.trim()) return undefined;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, Math.round(n)));
}

function readFacilities(value: unknown): string[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  const out: string[] = [];
  for (const raw of list) {
    if (typeof raw !== "string") continue;
    const token = raw.trim().toLowerCase().slice(0, 40);
    if (token && !out.includes(token)) out.push(token);
    if (out.length >= MAX_FACILITIES) break;
  }
  return out;
}

/** Cắt JSON khỏi phần model hay kèm thêm (```json, ghi chú trước/sau). */
function sliceJson(raw: string): string | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  return raw.slice(start, end + 1);
}

export function parseAiCriteria(raw: string | null | undefined): AiParseResult {
  const text = (raw ?? "").trim();
  if (!text) {
    return { ok: false, reason: "empty", message: "Model không trả về nội dung." };
  }
  const json = sliceJson(text);
  if (!json) {
    return {
      ok: false,
      reason: "json",
      message: "Model không trả về JSON hợp lệ, thử lại với câu ngắn hơn.",
    };
  }
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return {
      ok: false,
      reason: "json",
      message: "Model trả về JSON không hợp lệ, thử lại nhé.",
    };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, reason: "shape", message: "Kết quả từ model không đúng định dạng." };
  }
  const source = data as Record<string, unknown>;
  const ignored = DROP_KEYS.filter((key) => key in source);
  const urgent = readBool(source.urgent) === true;

  const sortRaw = typeof source.sortBy === "string" ? source.sortBy.trim().toLowerCase() : "";
  const radius = readRadius(source.radius);
  const criteria: AiCriteria = {
    facilities: [],
    sortBy: urgent
      ? "distance"
      : (SORTS as string[]).includes(sortRaw)
        ? (sortRaw as AiSortBy)
        : radius !== undefined
          ? "distance"
          : "smart",
  };
  // Chỉ true mới là ràng buộc; false model tự điền không được gửi thành bộ lọc loại trừ.
  if (readBool(source.isFree) === true) criteria.isFree = true;
  if (readBool(source.openNow ?? source.open_now) === true) criteria.openNow = true;
  if (readBool(source.wheelchair) === true) criteria.wheelchair = true;
  if (radius !== undefined) criteria.radius = radius;

  const type =
    typeof source.toiletType === "string"
      ? source.toiletType.trim().toUpperCase().replace(/\s+/g, "_")
      : "";
  if (TOILET_TYPES.has(type)) criteria.toiletType = type;

  for (const token of readFacilities(source.facilities)) {
    if (PUBLIC_TYPE_TOKENS.has(token)) {
      if (!criteria.toiletType) criteria.toiletType = "PUBLIC";
      continue;
    }
    criteria.facilities.push(token);
  }

  const queryRaw =
    typeof source.query === "string"
      ? source.query
      : typeof source.place === "string"
        ? source.place
        : "";
  const query = queryRaw.replace(/[\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim();
  if (query) criteria.query = query.slice(0, MAX_QUERY);

  const reply = readReply(source.reply);
  const result: AiParseSuccess = { ok: true, criteria, ignored, urgent };
  if (reply) result.reply = reply;
  return result;
}

export function describeCriteria(criteria: AiCriteria): string[] {
  const labels: string[] = [];
  if (criteria.isFree) labels.push("Miễn phí");
  if (criteria.openNow) labels.push("Đang mở");
  if (criteria.wheelchair) labels.push("Cho người khuyết tật");
  if (criteria.toiletType) labels.push(criteria.toiletType.toLowerCase());
  if (criteria.query) labels.push(`Quanh “${criteria.query.slice(0, 24)}”`);
  labels.push(`Bán kính ${formatRadius(criteria.radius ?? RADIUS_DEFAULT)}`);
  labels.push(
    criteria.sortBy === "rating"
      ? "Ưu tiên đánh giá cao"
      : criteria.sortBy === "smart"
        ? "Ưu tiên thông minh"
        : "Ưu tiên gần nhất",
  );
  return labels;
}

export function formatRadius(meters: number): string {
  return meters >= 1000
    ? `${(meters / 1000).toFixed(meters % 1000 === 0 ? 0 : 1)} km`
    : `${meters} m`;
}

/** Đổi danh sách `ignored` backend trả về thành nhãn ngắn cho UI. */
export function describeIgnoredCriteria(keys: string[]): string[] {
  const labels: string[] = [];
  const push = (label: string) => {
    if (label && !labels.includes(label)) labels.push(label);
  };
  for (const key of keys) {
    if (key.startsWith("facilities:")) {
      push(key.slice("facilities:".length).trim());
      continue;
    }
    push(IGNORED_LABELS[key] ?? key);
  }
  return labels;
}
