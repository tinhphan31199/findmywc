import { describe, expect, it } from "vitest";
import {
  createEmptyToiletFormValues,
  toiletFormToPayload,
  validateToiletForm,
} from "../src/lib/toilet-form";
import type { ToiletFormValues } from "../src/lib/toilet-form";

describe("toilet form validation", () => {
  it("requires valid coordinates on an otherwise empty form", () => {
    const errors = validateToiletForm(createEmptyToiletFormValues());
    expect(errors.latitude).toBe("Vui lòng nhập vĩ độ.");
    expect(errors.longitude).toBe("Vui lòng nhập kinh độ.");
    expect(errors.name).toBeUndefined();
    expect(errors.reviewCount).toBeUndefined();
  });

  it("accepts a valid payload and validates ranges/formats", () => {
    const base = createEmptyToiletFormValues();
    const valid: ToiletFormValues = {
      ...base,
      name: "  Bến Thành  ",
      ward: "  Phường Bến Nghé  ",
      landmarks: "  Công viên Tao Đàn, Chợ Bến Thành  ",
      latitude: "10.7769",
      longitude: "106.7009",
      isFree: "true",
      rating: "4.5",
      reviewCount: "3",
      openingTime: "08:00",
      openingHours: "08:00 - 22:00",
    };
    expect(validateToiletForm(valid)).toEqual({});
    expect(toiletFormToPayload(valid)).toMatchObject({
      name: "Bến Thành",
      ward: "Phường Bến Nghé",
      landmarks: "Công viên Tao Đàn, Chợ Bến Thành",
      latitude: 10.7769,
      longitude: 106.7009,
      isFree: true,
      gender: null,
      toiletType: null,
      rating: 4.5,
      cleanlinessScore: null,
      reviewCount: 3,
      openingTime: "08:00",
      closingTime: null,
      status: "ACTIVE",
      verificationStatus: "UNVERIFIED",
      source: "COMMUNITY",
    });

    const invalid = {
      ...base,
      latitude: "95",
      longitude: "-181",
      openingTime: "25:00",
      rating: "6",
      cleanlinessScore: "-1",
      reviewCount: "1.5",
    };
    const errors = validateToiletForm(invalid);
    expect(errors.latitude).toContain("-90");
    expect(errors.longitude).toContain("-180");
    expect(errors.openingTime).toContain("HH:MM");
    expect(errors.rating).toContain("0");
    expect(errors.cleanlinessScore).toContain("0");
    expect(errors.reviewCount).toContain("số nguyên");
  });
});
