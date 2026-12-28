import { describe, expect, it } from "vitest";
import {
  EMPTY_PARKING_FILTERS,
  EMPTY_PARKING_FORM,
  buildParkingSearchParams,
  hasActiveParkingFilters,
  parkingFormToPayload,
  parkingToFormValues,
  validateParkingForm,
} from "../src/lib/parkings";
import {
  parkingCoveredLabel,
  parkingFeeLabel,
  parkingKindLabel,
  parkingStatusLabel,
} from "../src/lib/format";
import type { Parking } from "../src/lib/types";

const PARKING: Parking = {
  id: "123e4567-e89b-12d3-a456-426614174000",
  name: "Bãi đỗ Chợ Bến Thành",
  address: "Lê Lợi, Quận 1",
  latitude: 10.7725,
  longitude: 106.698,
  kind: "car",
  fee: true,
  covered: false,
  capacity: 120,
  source: "OSM",
  sourceId: "way/123",
  status: "HIDDEN",
  createdBy: "admin:1",
  createdAt: "2026-12-01T10:00:00",
  updatedAt: "2026-12-02T10:00:00",
};

describe("parking search params", () => {
  it("omits empty filters, trims q, and appends paging when requested", () => {
    const params = buildParkingSearchParams(
      {
        ...EMPTY_PARKING_FILTERS,
        q: "  Bến Thành  ",
        status: "ACTIVE",
        kind: "car",
      },
      { page: 2, pageSize: 20 },
    );
    expect(params.toString()).toBe(
      "q=B%E1%BA%BFn+Th%C3%A0nh&status=ACTIVE&kind=car&page=2&pageSize=20",
    );
  });

  it("returns no params for empty filters and detects active filters", () => {
    expect(buildParkingSearchParams(EMPTY_PARKING_FILTERS).toString()).toBe("");
    expect(hasActiveParkingFilters(EMPTY_PARKING_FILTERS)).toBe(false);
    expect(hasActiveParkingFilters({ ...EMPTY_PARKING_FILTERS, q: "   " })).toBe(
      false,
    );
    expect(hasActiveParkingFilters({ ...EMPTY_PARKING_FILTERS, kind: "mixed" })).toBe(
      true,
    );
    expect(buildParkingSearchParams({ ...EMPTY_PARKING_FILTERS, status: "HIDDEN" }).toString()).toBe(
      "status=HIDDEN",
    );
  });
});

describe("parking form conversion and validation", () => {
  it("exposes defaults and converts a parking record to form values", () => {
    expect(EMPTY_PARKING_FORM).toMatchObject({
      kind: "mixed",
      source: "COMMUNITY",
      status: "ACTIVE",
      fee: "",
      covered: "",
    });

    expect(parkingToFormValues(PARKING)).toEqual({
      name: "Bãi đỗ Chợ Bến Thành",
      address: "Lê Lợi, Quận 1",
      latitude: "10.7725",
      longitude: "106.698",
      kind: "car",
      fee: "true",
      covered: "false",
      capacity: "120",
      source: "OSM",
      sourceId: "way/123",
      status: "HIDDEN",
    });
  });

  it("requires name and valid coordinates and validates capacity", () => {
    const emptyErrors = validateParkingForm(EMPTY_PARKING_FORM);
    expect(emptyErrors.name).toBeTruthy();
    expect(emptyErrors.latitude).toBeTruthy();
    expect(emptyErrors.longitude).toBeTruthy();
    expect(emptyErrors.capacity).toBeUndefined();

    for (const capacity of ["0", "100001", "abc", "1.5", "-2"]) {
      const errors = validateParkingForm({
        ...EMPTY_PARKING_FORM,
        name: "Bãi đỗ",
        latitude: "10.7725",
        longitude: "106.698",
        capacity,
      });
      expect(errors.capacity, capacity).toBeTruthy();
    }

    expect(
      validateParkingForm({
        ...EMPTY_PARKING_FORM,
        name: "Bãi đỗ",
        latitude: "10.7725",
        longitude: "106.698",
        capacity: "120",
      }),
    ).toEqual({});
  });

  it("rejects out-of-range coordinates and overlong optional fields", () => {
    const errors = validateParkingForm({
      ...EMPTY_PARKING_FORM,
      name: "a".repeat(256),
      address: "a".repeat(2001),
      latitude: "91",
      longitude: "-181",
      kind: "bus" as never,
      status: "DELETED" as never,
      source: "s".repeat(51),
      sourceId: "i".repeat(256),
    });
    expect(errors.name).toBeTruthy();
    expect(errors.address).toBeTruthy();
    expect(errors.latitude).toBeTruthy();
    expect(errors.longitude).toBeTruthy();
    expect(errors.kind).toBeTruthy();
    expect(errors.status).toBeTruthy();
    expect(errors.source).toBeTruthy();
    expect(errors.sourceId).toBeTruthy();
  });

  it("builds a trimmed payload with nulls for blank optional fields", () => {
    const payload = parkingFormToPayload({
      name: "  Bãi đỗ trung tâm  ",
      address: "  ",
      latitude: " 10.7725 ",
      longitude: "106.698",
      kind: "motorbike",
      fee: "false",
      covered: "true",
      capacity: " 80 ",
      source: " ",
      sourceId: "  way/9  ",
      status: "ACTIVE",
    });
    expect(payload).toEqual({
      name: "Bãi đỗ trung tâm",
      address: null,
      latitude: 10.7725,
      longitude: 106.698,
      kind: "motorbike",
      fee: false,
      covered: true,
      capacity: 80,
      source: null,
      sourceId: "way/9",
      status: "ACTIVE",
    });
  });

  it("maps unknown tri-state fields and blank capacity to null", () => {
    const payload = parkingFormToPayload({
      ...EMPTY_PARKING_FORM,
      name: "Bãi đỗ",
      latitude: "10.7725",
      longitude: "106.698",
    });
    expect(payload.fee).toBeNull();
    expect(payload.covered).toBeNull();
    expect(payload.capacity).toBeNull();
    expect(payload.address).toBeNull();
    expect(payload.source).toBe("COMMUNITY");
  });
});

describe("parking labels", () => {
  it("formats kind, status, fee, and covered values", () => {
    expect(parkingKindLabel("motorbike")).toBe("Xe máy");
    expect(parkingKindLabel("car")).toBe("Ô tô");
    expect(parkingKindLabel("mixed")).toBe("Xe máy & ô tô");
    expect(parkingStatusLabel("ACTIVE")).toBe("Đang hiển thị");
    expect(parkingStatusLabel("HIDDEN")).toBe("Đã ẩn");
    expect(parkingFeeLabel(true)).toBe("Có phí");
    expect(parkingFeeLabel(false)).toBe("Miễn phí");
    expect(parkingFeeLabel(null)).toBe("Chưa rõ");
    expect(parkingCoveredLabel(true)).toBe("Có mái che");
    expect(parkingCoveredLabel(false)).toBe("Không mái che");
    expect(parkingCoveredLabel(undefined)).toBe("Chưa rõ");
  });
});
