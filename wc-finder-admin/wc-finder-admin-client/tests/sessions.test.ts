import { describe, expect, it } from "vitest";
import {
  SESSION_PAGE_SIZE,
  buildSessionSearchParams,
  sessionDeviceLabel,
  sessionPlatformLabel,
  sessionPresenceLabel,
  sessionUserDisplayName,
} from "../src/lib/sessions";

const baseSession = {
  userId: "550e8400-e29b-41d4-a716-446655440000",
  email: "an@example.com",
  userName: null,
  deviceName: null,
  deviceId: null,
  platform: null,
};

describe("session helpers", () => {
  it("builds trimmed search params with paging", () => {
    expect(SESSION_PAGE_SIZE).toBe(20);
    expect(buildSessionSearchParams("  ").toString()).toBe("");
    expect(
      buildSessionSearchParams("  an@example.com ", { page: 2, pageSize: 20 }).toString(),
    ).toBe("q=an%40example.com&page=2&pageSize=20");
  });

  it("resolves user display name with name, email, and id fallbacks", () => {
    expect(sessionUserDisplayName({ ...baseSession, userName: "  Nguyễn An " })).toBe(
      "Nguyễn An",
    );
    expect(sessionUserDisplayName(baseSession)).toBe("an@example.com");
    expect(
      sessionUserDisplayName({ ...baseSession, email: "  " }),
    ).toBe("Người dùng #550e8400");
  });

  it("formats platform and device labels", () => {
    expect(sessionPlatformLabel("android")).toBe("Android");
    expect(sessionPlatformLabel("IOS")).toBe("iOS");
    expect(sessionPlatformLabel("web")).toBe("Web");
    expect(sessionPlatformLabel("harmony")).toBe("harmony");
    expect(sessionPlatformLabel(null)).toBe("Không rõ");
    expect(sessionDeviceLabel({ ...baseSession, deviceName: "Pixel 9" })).toBe(
      "Pixel 9",
    );
    expect(
      sessionDeviceLabel({ ...baseSession, deviceId: "abcdef1234567890" }),
    ).toBe("Thiết bị #abcdef12");
    expect(sessionDeviceLabel({ ...baseSession, platform: "ios" })).toBe("iOS");
  });

  it("labels in-app presence vs exited app", () => {
    expect(sessionPresenceLabel(true)).toBe("Trong app");
    expect(sessionPresenceLabel(false)).toBe("Đã thoát app");
  });
});
