import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import BottomSheet, {
  BottomSheetFlatList,
  BottomSheetScrollView,
  BottomSheetTextInput,
} from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addressApi } from "../services/address";
import { colors, fonts, outline, radius, shadow, spacing } from "../theme";
import { ArtIcon } from "./ArtIcon";
import { Chevron, CloseGlyph, XMark } from "./icons";
import { useMapStore } from "../stores/mapStore";
import { useHistory } from "../stores/history";
import { useSettings } from "../stores/settings";
import { useSheetBack } from "../hooks/useSheetBack";
import type { AreaSelection, NearbyFilters, Province, Ward } from "../types";

const RADII = [500, 1000, 2000, 5000];

// Đồng bộ enum ToiletType / ToiletGender của BE (chữ hoa).
const TOILET_TYPES = [
  ["PUBLIC", "WC công cộng"],
  ["MALL", "Trung tâm thương mại"],
  ["RESTAURANT", "Nhà hàng"],
  ["CAFE", "Quán cà phê"],
  ["CONVENIENCE_STORE", "Cửa hàng tiện lợi"],
  ["GAS_STATION", "Cây xăng"],
  ["TRANSPORT", "Giao thông"],
  ["PARK", "Công viên"],
  ["HOSPITAL", "Bệnh viện"],
  ["OTHER", "Khác"],
] as const;

const GENDERS = [
  ["MALE", "Nam"],
  ["FEMALE", "Nữ"],
  ["UNISEX", "Unisex"],
] as const;

type Picking = null | "province" | "ward";
type SheetTab = "filters" | "area";

// Spec section 19 filter sheet + area picker (provinces/wards lookup).
export const FilterSheet = forwardRef<
  BottomSheet,
  { onClose: () => void; onOpenChange?: (open: boolean) => void }
>(function FilterSheet({ onClose, onOpenChange }, ref) {
    const insets = useSafeAreaInsets();
    const { height: windowHeight } = useWindowDimensions();
    const maxDynamicContentSize = useMemo(
      () => Math.round((windowHeight - insets.top) * 0.85),
      [windowHeight, insets.top],
    );
    const setFilters = useMapStore((s) => s.setFilters);
    const defaultRadius = useSettings((s) => s.defaultRadius);
    const area = useMapStore((s) => s.area);
    const setArea = useMapStore((s) => s.setArea);
    const setCenter = useMapStore((s) => s.setCenter);
    const focusOn = useMapStore((s) => s.focusOn);

    const [draftFilters, setDraftFilters] = useState<NearbyFilters>(() => ({
      ...useMapStore.getState().filters,
    }));
    const [province, setProvince] = useState<Province | null>(null);
    const [ward, setWard] = useState<Ward | null>(null);
    const [picking, setPicking] = useState<Picking>(null);
    const [tab, setTab] = useState<SheetTab>("filters");
    const [search, setSearch] = useState("");
    const [debounced, setDebounced] = useState("");
    const [results, setResults] = useState<(Province | Ward)[]>([]);
    const [loading, setLoading] = useState(false);
    const [applying, setApplying] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [searchFocused, setSearchFocused] = useState(false);

    // Ref nội bộ để nút X / phím BACK đóng được sheet dù ref từ ngoài
    // (NearbyMapScreen) chỉ dùng để mở.
    const innerRef = useRef<BottomSheet>(null);
    const setSheetRef = useCallback(
      (node: BottomSheet | null) => {
        innerRef.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) (ref as { current: BottomSheet | null }).current = node;
      },
      [ref],
    );
    const [sheetOpen, setSheetOpen] = useState(false);

    // Phím BACK Android khi sheet đang mở: đóng sheet thay vì thoát app.
    useSheetBack(sheetOpen, () => innerRef.current?.close());

    const applySeqRef = useRef(0);

    const resetTransient = useCallback(() => {
      applySeqRef.current += 1;
      setApplying(false);
      setPicking(null);
      setTab("filters");
      setSearch("");
      setDebounced("");
      setResults([]);
      setLoading(false);
      setError(null);
      setSearchFocused(false);
    }, []);

    // Mở sheet: chép bản nháp từ store đang áp dụng; đóng là bỏ mọi thay đổi
    // chưa bấm Áp dụng.
    const syncDraftFromStore = useCallback(() => {
      const st = useMapStore.getState();
      setDraftFilters({ ...st.filters });
      const a = st.area;
      if (!a) {
        setProvince(null);
        setWard(null);
        return;
      }
      setProvince({
        code: a.provinceCode,
        name: a.provinceName,
        codename: null,
        division_type: null,
        phone_code: null,
        latitude: a.wardCode == null ? a.latitude : null,
        longitude: a.wardCode == null ? a.longitude : null,
      });
      setWard(
        a.wardCode == null
          ? null
          : {
              code: a.wardCode,
              name: a.wardName ?? "",
              codename: null,
              division_type: null,
              province_code: a.provinceCode,
              latitude: a.latitude,
              longitude: a.longitude,
            },
      );
    }, []);

    useEffect(() => {
      const t = setTimeout(() => setDebounced(search), 300);
      return () => clearTimeout(t);
    }, [search]);

    // Load picker results (debounced search).
    useEffect(() => {
      if (!picking) return;
      if (picking === "ward" && !province) return;
      let cancelled = false;
      setLoading(true);
      const p =
        picking === "province"
          ? addressApi.provinces(debounced || undefined)
          : addressApi.wards(province!.code, debounced || undefined);
      p.then(
        (r) => {
          if (!cancelled) {
            setResults(r.items);
            setLoading(false);
          }
        },
        () => {
          if (!cancelled) {
            setResults([]);
            setLoading(false);
          }
        },
      );
      return () => {
        cancelled = true;
      };
    }, [picking, debounced, province]);

    const openPicker = (which: Exclude<Picking, null>) => {
      setSearch("");
      setDebounced("");
      setPicking(which);
    };

    const updateDraft = useCallback((patch: Partial<NearbyFilters>) => {
      setDraftFilters((prev) => ({ ...prev, ...patch }));
    }, []);

    const toggle = (key: "free_only" | "wheelchair" | "open_now") =>
      setDraftFilters((prev) => ({
        ...prev,
        [key]: prev[key] ? undefined : true,
      }));

    const apply = async () => {
      if (applying) return;
      setError(null);
      // Phòng thủ: ward không bao giờ tồn tại thiếu province qua UI.
      if (ward && !province) {
        setError("Chọn tỉnh / thành phố trước khi chọn phường / xã.");
        return;
      }
      const seq = ++applySeqRef.current;
      const current = useMapStore.getState();
      const existingArea = current.area;
      const hasAreaDraft = province != null;
      const areaChanged = hasAreaDraft
        ? !existingArea ||
          existingArea.provinceCode !== province!.code ||
          (existingArea.wardCode ?? null) !== (ward?.code ?? null)
        : existingArea != null;

      let nextArea: AreaSelection | null = null;
      if (hasAreaDraft) {
        if (!areaChanged && existingArea) {
          nextArea = existingArea;
        } else {
          setApplying(true);
          try {
            let lat: number | null = ward?.latitude ?? province?.latitude ?? null;
            let lng: number | null = ward?.longitude ?? province?.longitude ?? null;
            // Ward from search list may lack coords: resolve via detail (lazy geocode).
            if (ward && (lat == null || lng == null)) {
              const d = await addressApi.wardDetail(ward.code);
              if (seq !== applySeqRef.current) return;
              lat = d.latitude;
              lng = d.longitude;
              if (lat != null) {
                setWard({ ...ward, latitude: lat, longitude: lng });
              }
            }
            if (seq !== applySeqRef.current) return;
            if (lat == null || lng == null) {
              setError("Không xác định được vị trí của khu vực này.");
              return;
            }
            nextArea = {
              provinceCode: province!.code,
              provinceName: province!.name,
              wardCode: ward?.code ?? null,
              wardName: ward?.name ?? null,
              latitude: lat,
              longitude: lng,
            };
          } catch {
            if (seq !== applySeqRef.current) return;
            setError("Không tải được tọa độ khu vực. Thử lại.");
            return;
          } finally {
            if (seq === applySeqRef.current) setApplying(false);
          }
        }
      }
      if (seq !== applySeqRef.current) return;

      const draft = draftFilters;
      const filtersChanged =
        draft.radius !== current.filters.radius ||
        draft.sort !== current.filters.sort ||
        !!draft.free_only !== !!current.filters.free_only ||
        !!draft.open_now !== !!current.filters.open_now ||
        !!draft.wheelchair !== !!current.filters.wheelchair ||
        (draft.gender ?? "") !== (current.filters.gender ?? "") ||
        (draft.toilet_type ?? "") !== (current.filters.toilet_type ?? "");
      if (filtersChanged) {
        setFilters({
          radius: draft.radius,
          sort: draft.sort,
          free_only: draft.free_only,
          wheelchair: draft.wheelchair,
          gender: draft.gender,
          open_now: draft.open_now,
          toilet_type: draft.toilet_type,
        });
      }
      if (areaChanged) {
        if (nextArea) {
          setArea(nextArea);
          setCenter({
            latitude: nextArea.latitude,
            longitude: nextArea.longitude,
          });
          // Focus map đúng tọa độ phường/xã vừa chọn: camera bay tới
          // (zoom 16) + ghim điểm xanh kèm tên khu vực.
          focusOn({
            latitude: nextArea.latitude,
            longitude: nextArea.longitude,
            name: nextArea.wardName
              ? `${nextArea.wardName}, ${nextArea.provinceName}`
              : nextArea.provinceName,
          });
          useHistory
            .getState()
            .log(
              "filter",
              `Lọc theo khu vực ${
                nextArea.wardName
                  ? `${nextArea.wardName}, ${nextArea.provinceName}`
                  : nextArea.provinceName
              }`,
            );
        } else {
          setArea(null);
        }
      }
      onClose();
    };

    const clearArea = () => {
      setProvince(null);
      setWard(null);
      setError(null);
    };

    // Xóa toàn bộ bộ lọc ở bản nháp; chỉ ghi vào store khi bấm Áp dụng.
    const clearAll = () => {
      setDraftFilters({ radius: defaultRadius, sort: "smart" });
      clearArea();
      setSearch("");
      setDebounced("");
      setResults([]);
      setPicking(null);
    };

    const filterCount = useMemo(() => {
      let n = 0;
      if (draftFilters.free_only) n += 1;
      if (draftFilters.open_now) n += 1;
      if (draftFilters.wheelchair) n += 1;
      if (draftFilters.gender) n += 1;
      if (draftFilters.toilet_type) n += 1;
      if (draftFilters.sort !== "smart") n += 1;
      if (draftFilters.radius !== defaultRadius) n += 1;
      return n;
    }, [draftFilters, defaultRadius]);

    const hasDraftArea = province != null || ward != null;
    const activeCount = filterCount + (hasDraftArea ? 1 : 0);
    const emptySearch = search.trim().length === 0;

    const applyBtn = (label: string, a11yLabel: string) => (
      <TouchableOpacity
        onPress={() => void apply()}
        disabled={applying}
        activeOpacity={0.85}
        style={styles.primaryBtn}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        accessibilityState={{ disabled: applying, busy: applying }}
      >
        {applying ? (
          <View style={styles.primaryBtnRow}>
            <ActivityIndicator size="small" color={colors.surface} />
            <Text style={styles.primaryBtnText}>Đang lưu…</Text>
          </View>
        ) : (
          <Text style={styles.primaryBtnText}>{label}</Text>
        )}
      </TouchableOpacity>
    );

    const errorNode = error ? (
      <View style={styles.errorBox} accessibilityLiveRegion="polite">
        <View style={styles.errorIcon}>
          <ArtIcon name="close" size={22} />
        </View>
        <Text style={styles.error}>{error}</Text>
      </View>
    ) : null;

    return (
      <BottomSheet
        ref={setSheetRef}
        index={-1}
        enableDynamicSizing
        maxDynamicContentSize={maxDynamicContentSize}
        topInset={insets.top}
        enablePanDownToClose
        onClose={() => {
          resetTransient();
          setSheetOpen(false);
          onOpenChange?.(false);
        }}
        onChange={(idx) => {
          const open = idx >= 0;
          setSheetOpen(open);
          onOpenChange?.(open);
          if (open) {
            resetTransient();
            syncDraftFromStore();
          } else {
            resetTransient();
          }
        }}
        // Manifest dùng adjustResize; nếu không khai báo ở đây, bottom-sheet
        // v4 tưởng adjustPan và tự dịch sheet theo bàn phím song song với OS
        // resize → sheet "bể" (toàn màn hình, list trắng) khi mở keyboard.
        keyboardBehavior="interactive"
        android_keyboardInputMode="adjustResize"
        backgroundStyle={styles.sheetBg}
        handleIndicatorStyle={styles.sheetHandle}
      >
        {picking ? (
          // BottomSheetFlatList phải là con trực tiếp của BottomSheet để
          // nhận đúng chiều cao + cử chỉ cuộn; nằm trong BottomSheetView sẽ
          // bị cắt danh sách và không cuộn được (báo lỗi "không show hết").
          <BottomSheetFlatList
            key={picking}
            data={results}
            keyExtractor={(item) => String(item.code)}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.listPad,
              { paddingBottom: spacing.xl + Math.max(insets.bottom, 8) },
            ]}
            initialNumToRender={20}
            maxToRenderPerBatch={24}
            windowSize={7}
            ListHeaderComponent={
              <View style={styles.header}>
                <View style={styles.head}>
                  <TouchableOpacity
                    onPress={() => setPicking(null)}
                    style={styles.backBtn}
                    hitSlop={8}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Quay lại bộ lọc"
                  >
                    <Chevron direction="left" size={14} color={colors.primaryDark} />
                  </TouchableOpacity>
                  <View style={styles.headCopy}>
                    <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
                      {picking === "province"
                        ? "Chọn tỉnh / thành phố"
                        : "Chọn phường / xã"}
                    </Text>
                    <Text style={styles.subtitle}>
                      {picking === "province"
                        ? "Chọn tỉnh hoặc thành phố trực thuộc."
                        : "Chọn phường / xã thuộc tỉnh đã chọn."}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => innerRef.current?.close()}
                    style={styles.closeBtn}
                    hitSlop={8}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Đóng bộ lọc"
                  >
                    <CloseGlyph size={20} color={colors.body} />
                  </TouchableOpacity>
                </View>

                <View style={styles.inputBlock}>
                  <Text style={styles.inputLabel}>
                    {picking === "province"
                      ? "Tìm tỉnh / thành phố"
                      : "Tìm phường / xã"}
                  </Text>
                  <View
                    style={[
                      styles.inputRow,
                      !emptySearch && styles.inputRowAction,
                      searchFocused && styles.inputRowFocused,
                    ]}
                  >
                    <ArtIcon name="search" size={22} />
                    <BottomSheetTextInput
                      style={styles.input}
                      placeholder={
                        picking === "province"
                          ? "VD: Hồ Chí Minh"
                          : "VD: Bến Nghé"
                      }
                      placeholderTextColor={colors.body}
                      value={search}
                      onChangeText={setSearch}
                      maxLength={100}
                      onFocus={() => setSearchFocused(true)}
                      onBlur={() => setSearchFocused(false)}
                      accessibilityLabel={
                        picking === "province"
                          ? "Tìm tỉnh thành phố"
                          : "Tìm phường xã"
                      }
                    />
                    {!emptySearch ? (
                      <TouchableOpacity
                        style={styles.clearBtn}
                        onPress={() => setSearch("")}
                        hitSlop={6}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel="Xóa từ khóa"
                      >
                        <CloseGlyph size={16} color={colors.body} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>

                {loading ? (
                  <View style={styles.statusRow}>
                    <ActivityIndicator size="small" color={colors.primaryDark} />
                    <Text style={styles.statusText}>Đang tải danh sách…</Text>
                  </View>
                ) : null}
              </View>
            }
            ListEmptyComponent={
              !loading ? (
                <View style={styles.errorBox} accessibilityLiveRegion="polite">
                  <View style={styles.errorIcon}>
                    <ArtIcon name="close" size={22} />
                  </View>
                  <Text style={styles.error}>
                    Không tìm thấy khu vực phù hợp. Thử từ khóa khác.
                  </Text>
                </View>
              ) : null
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.row}
                activeOpacity={0.75}
                onPress={() => {
                  if (picking === "province") {
                    setProvince(item as Province);
                    setWard(null);
                  } else {
                    setWard(item as Ward);
                  }
                  setPicking(null);
                }}
                accessibilityRole="button"
                accessibilityLabel={item.name}
              >
                <Text style={styles.rowText}>{item.name}</Text>
                <Chevron direction="right" size={13} color={colors.muted} />
              </TouchableOpacity>
            )}
          />
        ) : (
          <BottomSheetScrollView
            contentContainerStyle={[
              styles.listPad,
              { paddingBottom: spacing.xl + Math.max(insets.bottom, 8) },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.header}>
              <View style={styles.head}>
                <View style={styles.headBadge}>
                  <ArtIcon name="filter" size={26} />
                </View>
                <View style={styles.headCopy}>
                  <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
                    Bộ lọc{activeCount > 0 ? ` (${activeCount})` : ""}
                  </Text>
                  <Text style={styles.subtitle}>Lọc và sắp xếp WC quanh bạn.</Text>
                </View>
                <TouchableOpacity
                  onPress={() => innerRef.current?.close()}
                  style={styles.closeBtn}
                  hitSlop={8}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Đóng bộ lọc"
                >
                  <CloseGlyph size={20} color={colors.body} />
                </TouchableOpacity>
              </View>

              <View style={styles.tabs} accessibilityRole="tablist">
                <TouchableOpacity
                  onPress={() => setTab("filters")}
                  style={[styles.tabBtn, tab === "filters" && styles.tabBtnOn]}
                  activeOpacity={0.8}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === "filters" }}
                >
                  <Text
                    style={[styles.tabText, tab === "filters" && styles.tabTextOn]}
                    numberOfLines={1}
                  >
                    Lọc & Sắp xếp{filterCount > 0 ? ` (${filterCount})` : ""}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setTab("area")}
                  style={[styles.tabBtn, tab === "area" && styles.tabBtnOn]}
                  activeOpacity={0.8}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === "area" }}
                >
                  <Text
                    style={[styles.tabText, tab === "area" && styles.tabTextOn]}
                    numberOfLines={1}
                  >
                    Khu vực{hasDraftArea ? " •" : ""}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {tab === "filters" ? (
              <>
                <Text style={styles.group}>Sắp xếp</Text>
                <View style={styles.chips}>
                  {(
                    [
                      ["smart", "Gợi ý"],
                      ["distance", "Gần nhất"],
                      ["rating", "Đánh giá cao"],
                    ] as const
                  ).map(([v, label]) => (
                    <TouchableOpacity
                      key={v}
                      onPress={() => updateDraft({ sort: v })}
                      style={[styles.chip, draftFilters.sort === v && styles.chipOn]}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected: draftFilters.sort === v }}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          draftFilters.sort === v && styles.chipTextOn,
                        ]}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.group}>Khoảng cách</Text>
                <Text style={styles.groupSub}>
                  Tính từ {area ? (area.wardName ?? area.provinceName) : "vị trí của bạn"}
                  {draftFilters.radius === defaultRadius ? " • đang dùng mặc định" : ""}
                </Text>
                <View style={styles.chips}>
                  {RADII.map((r) => (
                    <TouchableOpacity
                      key={r}
                      onPress={() => updateDraft({ radius: r })}
                      style={[styles.chip, draftFilters.radius === r && styles.chipOn]}
                      accessibilityRole="button"
                      accessibilityLabel={r >= 1000 ? `${r / 1000}km` : `${r}m`}
                      accessibilityState={{ selected: draftFilters.radius === r }}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          draftFilters.radius === r && styles.chipTextOn,
                        ]}
                      >
                        {r >= 1000 ? `${r / 1000}km` : `${r}m`}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.group}>Tiện ích</Text>
                {(
                  [
                    ["free_only", "Miễn phí"],
                    ["wheelchair", "Xe lăn"],
                    ["open_now", "Đang mở"],
                  ] as const
                ).map(([key, label]) => (
                  <View style={styles.switchRow} key={key}>
                    <Text style={styles.switchLabel}>{label}</Text>
                    <Switch
                      value={!!draftFilters[key]}
                      onValueChange={() => toggle(key)}
                      trackColor={{ true: colors.accent }}
                      accessibilityLabel={label}
                    />
                  </View>
                ))}

                <Text style={styles.group}>Loại địa điểm</Text>
                <View style={styles.chips}>
                  {TOILET_TYPES.map(([v, label]) => {
                    const active =
                      (draftFilters.toilet_type ?? "").trim().toUpperCase() === v;
                    return (
                      <TouchableOpacity
                        key={v}
                        onPress={() =>
                          updateDraft({ toilet_type: active ? undefined : v })
                        }
                        style={[styles.chip, active && styles.chipOn]}
                        accessibilityRole="button"
                        accessibilityLabel={label}
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            active && styles.chipTextOn,
                          ]}
                        >
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.group}>Giới tính</Text>
                <View style={styles.chips}>
                  {GENDERS.map(([g, label]) => {
                    const active =
                      (draftFilters.gender ?? "").trim().toUpperCase() === g;
                    return (
                      <TouchableOpacity
                        key={g}
                        onPress={() =>
                          updateDraft({ gender: active ? undefined : g })
                        }
                        style={[styles.chip, active && styles.chipOn]}
                        accessibilityRole="button"
                        accessibilityLabel={label}
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[styles.chipText, active && styles.chipTextOn]}
                        >
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {errorNode}

                {applyBtn("Áp dụng", "Áp dụng")}

                <TouchableOpacity
                  onPress={clearAll}
                  style={styles.ghostBtn}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Xóa bộ lọc"
                >
                  <Text style={styles.ghostBtnText}>Xóa bộ lọc</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.group}>Chọn khu vực</Text>
                <TouchableOpacity
                  style={styles.select}
                  onPress={() => openPicker("province")}
                  accessibilityRole="button"
                  accessibilityLabel={
                    province
                      ? `Tỉnh / thành phố: ${province.name}`
                      : "Chọn tỉnh / thành phố"
                  }
                >
                  <Text
                    style={province ? styles.selectText : styles.placeholder}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {province ? province.name : "Chọn tỉnh / thành phố"}
                  </Text>
                  <Chevron direction="right" size={13} color={colors.muted} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.select, !province && styles.disabled]}
                  onPress={() => province && openPicker("ward")}
                  disabled={!province}
                  accessibilityRole="button"
                  accessibilityLabel={
                    ward ? `Phường / xã: ${ward.name}` : "Chọn phường / xã"
                  }
                  accessibilityState={{ disabled: !province }}
                >
                  <Text
                    style={ward ? styles.selectText : styles.placeholder}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {ward ? ward.name : "Chọn phường / xã"}
                  </Text>
                  <Chevron direction="right" size={13} color={colors.muted} />
                </TouchableOpacity>
                {hasDraftArea && (
                  <TouchableOpacity
                    onPress={clearArea}
                    style={styles.clearRow}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Xóa khu vực đã chọn"
                  >
                    <XMark size={12} color={colors.error} />
                    <Text style={styles.clear}>
                      Xóa khu vực ({ward?.name ?? province?.name})
                    </Text>
                  </TouchableOpacity>
                )}

                {errorNode}

                {(province || area) &&
                  applyBtn("Áp dụng khu vực", "Áp dụng khu vực")}
              </>
            )}
          </BottomSheetScrollView>
        )}
      </BottomSheet>
    );
});

const styles = StyleSheet.create({
  sheetBg: {
    backgroundColor: colors.surface,
    borderTopWidth: 3,
    borderTopColor: colors.aqua,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  sheetHandle: {
    backgroundColor: colors.aqua,
    width: 48,
    height: 5,
  },
  listPad: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  header: { gap: spacing.md, paddingBottom: spacing.sm },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minWidth: 0,
  },
  headBadge: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua25,
    flexShrink: 0,
  },
  headCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  subtitle: {
    includeFontPadding: false,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    flexShrink: 0,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    flexShrink: 0,
  },
  inputBlock: { gap: spacing.sm },
  inputLabel: {
    includeFontPadding: false,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
    borderRadius: radius.card,
    paddingLeft: spacing.md,
    paddingRight: spacing.md,
    minHeight: 56,
    minWidth: 0,
  },
  inputRowAction: { paddingRight: spacing.xs },
  inputRowFocused: {
    borderColor: colors.primaryDark,
    backgroundColor: colors.surface,
  },
  input: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.medium,
    color: colors.ink,
    paddingVertical: spacing.md,
  },
  clearBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
    flexShrink: 0,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  tabs: {
    flexDirection: "row",
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  tabBtnOn: {
    backgroundColor: colors.primaryDark,
  },
  tabText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.semiBold,
    color: colors.body,
  },
  tabTextOn: {
    color: colors.surface,
    fontFamily: fonts.bold,
  },
  group: {
    marginTop: spacing.sm,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  groupSub: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  select: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
    borderRadius: radius.card,
    paddingLeft: spacing.md,
    paddingRight: spacing.md,
    minHeight: 56,
    minWidth: 0,
    gap: spacing.sm,
  },
  disabled: { opacity: 0.5 },
  selectText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.ink,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    fontSize: 15,
    lineHeight: 21,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  placeholder: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.body,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.medium,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  clear: { color: colors.errorText, fontSize: 14, lineHeight: 20, fontFamily: fonts.semiBold },
  clearRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 44,
    alignSelf: "flex-start",
    paddingRight: spacing.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    minHeight: 56,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.medium,
    color: colors.ink,
  },
  errorBox: {
    backgroundColor: colors.roseBg,
    borderWidth: 1,
    borderColor: outline.danger45,
    borderRadius: radius.input,
    padding: spacing.lg,
    gap: spacing.sm,
    alignItems: "center",
  },
  errorIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: outline.danger40,
  },
  error: {
    color: colors.errorText,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.bold,
    textAlign: "center",
  },
  primaryBtn: {
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.pop,
  },
  primaryBtnRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  primaryBtnText: {
    includeFontPadding: false,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  ghostBtn: {
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  ghostBtnText: {
    includeFontPadding: false,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  chips: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  chip: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: "center",
  },
  chipOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  chipText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    color: colors.ink,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 20,
  },
  chipTextOn: { color: colors.surface },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.xs,
    minHeight: 48,
  },
  switchLabel: { fontSize: 14, lineHeight: 20, fontFamily: fonts.regular, color: colors.ink },
});
