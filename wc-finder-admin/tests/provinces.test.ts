import { describe, expect, it } from "vitest";
import {
  EMPTY_PROVINCE_FORM,
  EMPTY_WARD_FORM,
  buildProvinceCreatePayload,
  buildProvinceSearchParams,
  buildProvinceUpdatePayload,
  buildWardCreatePayload,
  buildWardSearchParams,
  buildWardUpdatePayload,
  provinceToFormValues,
  validateProvinceForm,
  validateWardForm,
  wardToFormValues,
} from "../src/lib/provinces";
import type { Province, Ward } from "../src/lib/types";

const SAMPLE_PROVINCE: Province = {
  code: 1,
  name: "Thành phố Hà Nội",
  codename: "ha_noi",
  divisionType: "Thành phố trung ương",
  phoneCode: 24,
  latitude: 21.0285,
  longitude: 105.8542,
  wardCount: 12,
};

const SAMPLE_WARD: Ward = {
  code: 1,
  name: "Phường Phúc Xá",
  codename: "phuc_xa",
  divisionType: "Phường",
  provinceCode: 1,
  latitude: 21.046,
  longitude: 105.848,
};

describe("province helpers", () => {
  it("converts API records to trimmed form values", () => {
    expect(provinceToFormValues(SAMPLE_PROVINCE)).toEqual({
      code: "1",
      name: "Thành phố Hà Nội",
      codename: "ha_noi",
      divisionType: "Thành phố trung ương",
      phoneCode: "24",
      latitude: "21.0285",
      longitude: "105.8542",
    });
    expect(
      provinceToFormValues({
        ...SAMPLE_PROVINCE,
        codename: null,
        divisionType: null,
        phoneCode: null,
        latitude: null,
        longitude: null,
      }),
    ).toMatchObject({
      codename: "",
      divisionType: "",
      phoneCode: "",
      latitude: "",
      longitude: "",
    });
  });

  it("validates required province fields and positive integer code", () => {
    const errors = validateProvinceForm(EMPTY_PROVINCE_FORM);
    expect(errors.code).toBe("Mã tỉnh/thành không được để trống.");
    expect(errors.name).toBe("Tên tỉnh/thành không được để trống.");

    for (const code of ["0", "-2", "abc", "1.5"]) {
      expect(
        validateProvinceForm({ ...EMPTY_PROVINCE_FORM, code, name: "A" }).code,
      ).toBe("Mã tỉnh/thành phải là số nguyên dương.");
    }

    const updateErrors = validateProvinceForm(
      { ...EMPTY_PROVINCE_FORM, code: "", name: "A" },
      { requireCode: false },
    );
    expect(updateErrors.code).toBeUndefined();
    expect(updateErrors.name).toBeUndefined();
  });

  it("validates optional province text, phone code and coordinates", () => {
    const base = {
      ...EMPTY_PROVINCE_FORM,
      code: "1",
      name: "Hà Nội",
    };

    expect(
      validateProvinceForm({ ...base, name: "x".repeat(256) }).name,
    ).toBe("Tên tỉnh/thành tối đa 255 ký tự.");
    expect(
      validateProvinceForm({ ...base, codename: "x".repeat(256) }).codename,
    ).toBe("Codename tối đa 255 ký tự.");
    expect(
      validateProvinceForm({ ...base, divisionType: "x".repeat(101) })
        .divisionType,
    ).toBe("Loại đơn vị hành chính tối đa 100 ký tự.");
    expect(validateProvinceForm({ ...base, phoneCode: "-1" }).phoneCode).toBe(
      "Mã điện thoại không hợp lệ.",
    );
    expect(validateProvinceForm({ ...base, phoneCode: "24.5" }).phoneCode).toBe(
      "Mã điện thoại không hợp lệ.",
    );
    expect(validateProvinceForm({ ...base, latitude: "91" }).latitude).toBe(
      "Vĩ độ phải trong khoảng -90 đến 90.",
    );
    expect(validateProvinceForm({ ...base, longitude: "-181" }).longitude).toBe(
      "Kinh độ phải trong khoảng -180 đến 180.",
    );
    expect(validateProvinceForm({ ...base, latitude: "abc" }).latitude).toBe(
      "Vĩ độ phải trong khoảng -90 đến 90.",
    );
    expect(
      validateProvinceForm({
        ...base,
        codename: " ha_noi ",
        divisionType: " Thành phố ",
        phoneCode: "24",
        latitude: "-90",
        longitude: "180",
      }),
    ).toEqual({});
  });

  it("builds province create and update payloads", () => {
    const values = {
      code: " 79 ",
      name: " Thành phố Hồ Chí Minh ",
      codename: " ho_chi_minh ",
      divisionType: " ",
      phoneCode: "28",
      latitude: "10.8231",
      longitude: "106.6297",
    };

    expect(buildProvinceCreatePayload(values)).toEqual({
      code: 79,
      name: "Thành phố Hồ Chí Minh",
      codename: "ho_chi_minh",
      divisionType: null,
      phoneCode: 28,
      latitude: 10.8231,
      longitude: 106.6297,
    });

    expect(
      buildProvinceCreatePayload({
        ...EMPTY_PROVINCE_FORM,
        code: "2",
        name: "Tỉnh A",
      }),
    ).toEqual({
      code: 2,
      name: "Tỉnh A",
      codename: null,
      divisionType: null,
      phoneCode: null,
      latitude: null,
      longitude: null,
    });

    expect(buildProvinceUpdatePayload(values)).toEqual({
      name: "Thành phố Hồ Chí Minh",
      codename: "ho_chi_minh",
      divisionType: null,
      phoneCode: 28,
      latitude: 10.8231,
      longitude: 106.6297,
    });
    expect("code" in buildProvinceUpdatePayload(values)).toBe(false);
  });

  it("builds trimmed province/ward search params", () => {
    expect(buildProvinceSearchParams("  Hà Nội  ").toString()).toBe(
      "q=H%C3%A0+N%E1%BB%99i",
    );
    expect(buildProvinceSearchParams("   ").toString()).toBe("");
    expect(buildWardSearchParams("  phúc ").toString()).toBe(
      "q=ph%C3%BAc",
    );
    expect(buildWardSearchParams("").toString()).toBe("");
  });
});

describe("ward helpers", () => {
  it("converts API records to form values", () => {
    expect(wardToFormValues(SAMPLE_WARD)).toEqual({
      code: "1",
      name: "Phường Phúc Xá",
      codename: "phuc_xa",
      divisionType: "Phường",
      latitude: "21.046",
      longitude: "105.848",
    });
  });

  it("validates ward code, name, text limits and coordinates", () => {
    const errors = validateWardForm(EMPTY_WARD_FORM);
    expect(errors.code).toBe("Mã phường/xã không được để trống.");
    expect(errors.name).toBe("Tên phường/xã không được để trống.");

    const base = { ...EMPTY_WARD_FORM, code: "10", name: "Phường A" };
    expect(validateWardForm({ ...base, code: "-1" }).code).toBe(
      "Mã phường/xã phải là số nguyên dương.",
    );
    expect(validateWardForm({ ...base, name: "x".repeat(256) }).name).toBe(
      "Tên phường/xã tối đa 255 ký tự.",
    );
    expect(validateWardForm({ ...base, codename: "x".repeat(256) }).codename).toBe(
      "Codename tối đa 255 ký tự.",
    );
    expect(
      validateWardForm({ ...base, divisionType: "x".repeat(101) }).divisionType,
    ).toBe("Loại đơn vị hành chính tối đa 100 ký tự.");
    expect(validateWardForm({ ...base, latitude: "-91" }).latitude).toBe(
      "Vĩ độ phải trong khoảng -90 đến 90.",
    );
    expect(validateWardForm({ ...base, longitude: "181" }).longitude).toBe(
      "Kinh độ phải trong khoảng -180 đến 180.",
    );

    const updateErrors = validateWardForm(
      { ...EMPTY_WARD_FORM, code: "", name: "Phường A" },
      { requireCode: false },
    );
    expect(updateErrors).toEqual({});
  });

  it("builds ward create and update payloads", () => {
    const values = {
      code: " 123 ",
      name: " Phường Bến Nghé ",
      codename: " ben_nghe ",
      divisionType: "",
      latitude: "10.776",
      longitude: "106.703",
    };

    expect(buildWardCreatePayload(values)).toEqual({
      code: 123,
      name: "Phường Bến Nghé",
      codename: "ben_nghe",
      divisionType: null,
      latitude: 10.776,
      longitude: 106.703,
    });
    const updatePayload = buildWardUpdatePayload(values);
    expect(updatePayload).toEqual({
      name: "Phường Bến Nghé",
      codename: "ben_nghe",
      divisionType: null,
      latitude: 10.776,
      longitude: 106.703,
    });
    expect("code" in updatePayload).toBe(false);
    expect(
      buildWardUpdatePayload({
        ...EMPTY_WARD_FORM,
        name: "Phường A",
      }),
    ).toEqual({
      name: "Phường A",
      codename: null,
      divisionType: null,
      latitude: null,
      longitude: null,
    });
  });
});
