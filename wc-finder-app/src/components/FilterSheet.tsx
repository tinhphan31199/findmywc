import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetFlatList,
  BottomSheetScrollView,
  BottomSheetTextInput,
  type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addressApi } from "../services/address";
import { toiletApi } from "../services/toilets";
import { colors, fonts, spacing } from "../theme";
import { BOTTOM_NAV_HEIGHT } from "./BottomNav";
import { ArtButton } from "./ArtButton";
import { Chevron, XMark } from "./icons";
import { useMapStore } from "../stores/mapStore";
import { useHistory } from "../stores/history";
import { useSettings } from "../stores/settings";
import { useSheetBack } from "../hooks/useSheetBack";
import { requireLogin } from "../utils/requireAuth";
import type { AiScannedToilet, NearbyFilters, Province, Ward } from "../types";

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
  { onClose: () => void; onRequireLogin?: () => void }
>(function FilterSheet({ onClose, onRequireLogin }, ref) {
    const snapPoints = useMemo(() => ["85%"], []);
    const filters = useMapStore((s) => s.filters);
    const setFilters = useMapStore((s) => s.setFilters);
    const resetFilters = useMapStore((s) => s.resetFilters);
    const defaultRadius = useSettings((s) => s.defaultRadius);
    const area = useMapStore((s) => s.area);
    const setArea = useMapStore((s) => s.setArea);
    const setCenter = useMapStore((s) => s.setCenter);
    const focusOn = useMapStore((s) => s.focusOn);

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
    const [scanning, setScanning] = useState(false);
    const [scanStatus, setScanStatus] = useState<string | null>(null);
    const [scanError, setScanError] = useState<string | null>(null);
    const [scanItems, setScanItems] = useState<AiScannedToilet[]>([]);
    const [scannedFor, setScannedFor] = useState<string | null>(null);
    const insets = useSafeAreaInsets();

    // Ref nội bộ để nút X / phím BACK đóng được sheet dù ref từ ngoài
    // (HomeScreen) chỉ dùng để mở.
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
    // Đóng sheet/unmount -> dừng poll AI nền thay vì gọi tiếp tới 180s.
    const scanAliveRef = useRef(true);
    useEffect(() => {
      return () => {
        scanAliveRef.current = false;
      };
    }, []);

    // Phím BACK Android khi sheet đang mở: đóng sheet thay vì thoát app.
    useSheetBack(sheetOpen, () => innerRef.current?.close());

    // Chạm vùng tối bên ngoài để đóng; không có backdrop thì sheet chỉ
    // đóng được bằng cách kéo tay nắm.
    const renderBackdrop = useCallback(
      (props: BottomSheetBackdropProps) => (
        <BottomSheetBackdrop
          {...props}
          appearsOnIndex={0}
          disappearsOnIndex={-1}
          pressBehavior="close"
          opacity={0.45}
        />
      ),
      [],
    );

    // Sync local pickers with stored area (e.g. reopening the sheet).
    useEffect(() => {
      if (!area) return;
      setProvince((p) =>
        p?.code === area.provinceCode
          ? p
          : {
              code: area.provinceCode,
              name: area.provinceName,
              codename: null,
              division_type: null,
              phone_code: null,
              // Giữ tọa độ area để Apply lại không lỗi khi province gốc thiếu coords.
              latitude: area.wardCode == null ? area.latitude : (p?.latitude ?? null),
              longitude: area.wardCode == null ? area.longitude : (p?.longitude ?? null),
            },
      );
      setWard((w) =>
        area.wardCode == null
          ? null
          : w?.code === area.wardCode
            ? w
            : {
                code: area.wardCode,
                name: area.wardName ?? "",
                codename: null,
                division_type: null,
                province_code: area.provinceCode,
                latitude: area.latitude,
                longitude: area.longitude,
              },
      );
    }, [area]);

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

    const toggle = (key: "free_only" | "wheelchair" | "open_now") =>
      setFilters({
        [key]: filters[key] ? undefined : true,
      } as Partial<NearbyFilters>);

    const apply = async () => {
      setError(null);
      if (!province && !ward) {
        onClose();
        return;
      }
      // Phòng thủ: ward không bao giờ tồn tại thiếu province qua UI,
      // nhưng guard để không crash `province!` bên dưới.
      if (!province) {
        onClose();
        return;
      }
      setApplying(true);
      try {
        let lat: number | null = ward?.latitude ?? province?.latitude ?? null;
        let lng: number | null = ward?.longitude ?? province?.longitude ?? null;
        // Ward from search list may lack coords: resolve via detail (lazy geocode).
        if (ward && (lat == null || lng == null)) {
          const d = await addressApi.wardDetail(ward.code);
          lat = d.latitude;
          lng = d.longitude;
          if (lat != null) {
            setWard({ ...ward, latitude: lat, longitude: lng });
          }
        }
        if (lat == null || lng == null) {
          setError("Không xác định được vị trí của khu vực này.");
          return;
        }
        setArea({
          provinceCode: province!.code,
          provinceName: province!.name,
          wardCode: ward?.code ?? null,
          wardName: ward?.name ?? null,
          latitude: lat,
          longitude: lng,
        });
        setCenter({ latitude: lat, longitude: lng });
        // Focus map đúng tọa độ phường/xã vừa chọn: camera bay tới
        // (zoom 16) + ghim điểm xanh kèm tên khu vực.
        focusOn({
          latitude: lat,
          longitude: lng,
          name: ward ? `${ward.name}, ${province!.name}` : province!.name,
        });
        useHistory
          .getState()
          .log(
            "filter",
            `Lọc theo khu vực ${ward ? `${ward.name}, ${province!.name}` : province!.name}`,
          );
        onClose();
      } catch {
        setError("Không tải được tọa độ khu vực. Thử lại.");
      } finally {
        setApplying(false);
      }
    };

    const clearArea = () => {
      setArea(null);
      setProvince(null);
      setWard(null);
      setError(null);
      setScanItems([]);
      setScannedFor(null);
      setScanStatus(null);
      setScanError(null);
    };

    // Xóa toàn bộ bộ lọc: store về mặc định + dọn state chọn trong sheet.
    const clearAll = () => {
      resetFilters(defaultRadius);
      clearArea();
      setSearch("");
      setDebounced("");
      setResults([]);
      setPicking(null);
    };

    const locationLabel = () => {
      if (!province) return "";
      return ward ? `${ward.name}, ${province.name}` : province.name;
    };

    const filterCount = useMemo(() => {
      let n = 0;
      if (filters.free_only) n += 1;
      if (filters.open_now) n += 1;
      if (filters.wheelchair) n += 1;
      if (filters.gender) n += 1;
      if (filters.toilet_type) n += 1;
      if (filters.sort !== "smart") n += 1;
      if (filters.radius !== defaultRadius) n += 1;
      return n;
    }, [filters, defaultRadius]);

    const activeCount = filterCount + (area ? 1 : 0);

    // Tọa độ BE trả về dạng [lat, lng] (đã chuẩn hoá). Trả null nếu thiếu.
    const scanCoords = (
      it: AiScannedToilet,
    ): { latitude: number; longitude: number } | null => {
      const c = it.coordinates;
      if (!Array.isArray(c) || c.length < 2) return null;
      const lat = Number(c[0]);
      const lng = Number(c[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
      return { latitude: lat, longitude: lng };
    };

    // Bấm vào 1 kết quả AI: đóng sheet, focus bản đồ đúng vị trí WC đó.
    const focusScanItem = (it: AiScannedToilet) => {
      const target = scanCoords(it);
      if (!target) return;
      focusOn({ ...target, id: it.id ?? undefined, name: it.name });
      onClose();
    };

    // Nút "Quét WC": POST nhận job ngay (202) rồi poll job mỗi 2s.
    // Trong lúc chờ hiện "đang tìm kiếm trong khu vực này…", xong mới view.
    // Chỉ tài khoản đã đăng nhập mới quét (BE chặn token ẩn danh, chống
    // lạm dụng chi phí Gemini) -> khách được mời đăng nhập.
    const scan = async () => {
      if (!province || scanning) return;
      if (onRequireLogin && !requireLogin(onRequireLogin, "tìm WC bằng AI")) {
        innerRef.current?.close();
        return;
      }
      setScanError(null);
      setScanning(true);
      scanAliveRef.current = true;
      try {
        let lat = ward?.latitude ?? province?.latitude ?? null;
        let lng = ward?.longitude ?? province?.longitude ?? null;
        if (ward && (lat == null || lng == null)) {
          const d = await addressApi.wardDetail(ward.code);
          lat = d.latitude;
          lng = d.longitude;
        }
        const label = locationLabel();
        setScanStatus(`Đang tìm kiếm WC trong khu vực ${label}…`);
        const job = await toiletApi.aiScanAndWait(
          label,
          lat ?? undefined,
          lng ?? undefined,
          10,
          {
            intervalMs: 2000,
            onTick: (ms) => {
              if (scanAliveRef.current)
                setScanStatus(
                  `Đang tìm kiếm WC trong khu vực ${label}… (${Math.round(ms / 1000)}s)`,
                );
            },
            cancelled: () => !scanAliveRef.current,
          },
        );
        if (!scanAliveRef.current) return;
        if (job.status === "failed") {
          setScanError(job.error || "Quét WC thất bại. Thử lại.");
          return;
        }
        setScanItems(job.items);
        setScannedFor(job.location);
      } catch (e) {
        if (!scanAliveRef.current) return;
        if ((e as Error)?.message === "timeout") {
          setScanError("Quét WC quá lâu, thử lại sau.");
        } else {
          setScanError("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
        }
      } finally {
        scanAliveRef.current = false;
        setScanning(false);
        setScanStatus(null);
      }
    };

    return (
      <BottomSheet
        ref={setSheetRef}
        index={-1}
        snapPoints={snapPoints}
        enablePanDownToClose
        onChange={(idx) => {
          if (idx < 0) scanAliveRef.current = false;
          setSheetOpen(idx >= 0);
        }}
        backdropComponent={renderBackdrop}
        // Manifest dùng adjustResize; nếu không khai báo ở đây, bottom-sheet
        // v4 tưởng adjustPan và tự dịch sheet theo bàn phím song song với OS
        // resize → sheet "bể" (toàn màn hình, list trắng) khi mở keyboard.
        keyboardBehavior="interactive"
        android_keyboardInputMode="adjustResize"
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
            style={styles.pickerList}
            contentContainerStyle={[
              styles.pickerListPad,
              {
                paddingHorizontal: spacing.xl,
                // + nav: sheet trượt tới đáy màn, BottomNav overlay che đáy.
                paddingBottom:
                  spacing.xl * 2 + BOTTOM_NAV_HEIGHT + Math.max(insets.bottom, 8),
              },
            ]}
            initialNumToRender={20}
            maxToRenderPerBatch={24}
            windowSize={7}
            ListHeaderComponent={
              <View style={styles.pickerHeadWrap}>
                <View style={styles.pickerHead}>
                  <TouchableOpacity
                    onPress={() => setPicking(null)}
                    style={styles.backRow}
                  >
                    <Chevron direction="left" size={13} color={colors.primaryDark} />
                    <Text style={styles.back}>Quay lại</Text>
                  </TouchableOpacity>
                  <Text style={styles.title}>
                    {picking === "province" ? "Chọn tỉnh / thành phố" : "Chọn phường / xã"}
                  </Text>
                </View>
                <BottomSheetTextInput
                  style={styles.input}
                  placeholder="Tìm kiếm..."
                  placeholderTextColor={colors.muted}
                  value={search}
                  onChangeText={setSearch}
                  maxLength={100}
                />
                {loading && <ActivityIndicator color={colors.primary} />}
              </View>
            }
            ListEmptyComponent={
              !loading ? (
                <Text style={styles.pickerEmpty}>
                  Không tìm thấy. Thử từ khóa khác.
                </Text>
              ) : null
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.row}
                onPress={() => {
                  if (picking === "province") {
                    setProvince(item as Province);
                    setWard(null);
                  } else {
                    setWard(item as Ward);
                  }
                  setPicking(null);
                }}
              >
                <Text style={styles.rowText}>{item.name}</Text>
              </TouchableOpacity>
            )}
          />
        ) : (
          <BottomSheetScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              {
                paddingBottom:
                  spacing.xl * 2 + BOTTOM_NAV_HEIGHT + Math.max(insets.bottom, 8),
              },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.titleRow}>
              <Text style={styles.title}>
                Bộ lọc{activeCount > 0 ? ` (${activeCount})` : ""}
              </Text>
              <TouchableOpacity
                onPress={() => innerRef.current?.close()}
                hitSlop={10}
                style={styles.closeBtn}
                accessibilityLabel="Đóng bộ lọc"
                accessibilityRole="button"
              >
                <XMark size={16} color={colors.primaryDark} />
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
                  Khu vực & AI{area ? " •" : ""}
                </Text>
              </TouchableOpacity>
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
                      onPress={() => setFilters({ sort: v })}
                      style={[styles.chip, filters.sort === v && styles.chipOn]}
                    >
                      <Text
                        style={[styles.chipText, filters.sort === v && styles.chipTextOn]}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.group}>Khoảng cách</Text>
                <Text style={styles.groupSub}>
                  Tính từ {area ? (area.wardName ?? area.provinceName) : "vị trí của bạn"}
                  {filters.radius === defaultRadius ? " • đang dùng mặc định" : ""}
                </Text>
                <View style={styles.chips}>
                  {RADII.map((r) => (
                    <TouchableOpacity
                      key={r}
                      onPress={() => setFilters({ radius: r })}
                      style={[styles.chip, filters.radius === r && styles.chipOn]}
                    >
                      <Text
                        style={[styles.chipText, filters.radius === r && styles.chipTextOn]}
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
                      value={!!filters[key]}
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
                      (filters.toilet_type ?? "").trim().toUpperCase() === v;
                    return (
                      <TouchableOpacity
                        key={v}
                        onPress={() =>
                          setFilters({ toilet_type: active ? undefined : v })
                        }
                        style={[styles.chip, active && styles.chipOn]}
                        accessibilityLabel={label}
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
                      (filters.gender ?? "").trim().toUpperCase() === g;
                    return (
                      <TouchableOpacity
                        key={g}
                        onPress={() =>
                          setFilters({ gender: active ? undefined : g })
                        }
                        style={[styles.chip, active && styles.chipOn]}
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

                {error && <Text style={styles.error}>{error}</Text>}

                <ArtButton
                  art={applying ? "filterApplyBusy" : "filterApply"}
                  onPress={apply}
                  disabled={applying}
                  accessibilityLabel="Áp dụng"
                  style={styles.applyWrap}
                  fluid
                />
                <ArtButton
                  art="filterClear"
                  onPress={clearAll}
                  accessibilityLabel="Xóa bộ lọc"
                  style={styles.clearAllWrap}
                  fluid
                />
              </>
            ) : (
              <>
                <Text style={styles.group}>Chọn khu vực</Text>
                <TouchableOpacity
                  style={styles.select}
                  onPress={() => openPicker("province")}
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
                {area && (
                  <TouchableOpacity
                    onPress={clearArea}
                    style={styles.clearRow}
                    hitSlop={8}
                    accessibilityLabel="Xóa khu vực đã chọn"
                  >
                    <XMark size={12} color={colors.error} />
                    <Text style={styles.clear}>
                      Xóa khu vực ({area.wardName ?? area.provinceName})
                    </Text>
                  </TouchableOpacity>
                )}

                {error && <Text style={styles.error}>{error}</Text>}

                {province && (
                  <ArtButton
                    art={applying ? "filterApplyBusy" : "filterApply"}
                    onPress={apply}
                    disabled={applying}
                    accessibilityLabel="Áp dụng khu vực"
                    style={styles.applyAreaWrap}
                    fluid
                  />
                )}

                <View style={styles.sectionDivider} />

                <Text style={styles.group}>Quét WC quanh khu vực</Text>
                <ArtButton
                  art={scanning ? "filterScanBusy" : "filterScan"}
                  onPress={scan}
                  disabled={!province || scanning}
                  accessibilityLabel="Quét WC bằng AI"
                  style={styles.scanWrap}
                  fluid
                />
                {!province && (
                  <Text style={styles.hint}>Chọn tỉnh/thành để quét WC quanh khu vực.</Text>
                )}
                {scanning && !!scanStatus && (
                  <Text style={styles.hint}>{scanStatus}</Text>
                )}
                {scanError && <Text style={styles.error}>{scanError}</Text>}
                {scannedFor && !scanError && (
                  <View style={styles.scanBox}>
                    <Text style={styles.scanTitle}>
                      Kết quả tìm kiếm — {scannedFor} ({scanItems.length})
                    </Text>
                    {scanItems.length === 0 && (
                      <Text style={styles.scanEmpty}>
                        Chưa tìm thấy WC nào quanh khu vực này.
                      </Text>
                    )}
                    {scanItems.map((it, i) => {
                      const target = scanCoords(it);
                      return (
                        <TouchableOpacity
                          key={`${it.name}-${i}`}
                          style={[styles.scanItem, !target && styles.scanItemNoCoords]}
                          onPress={() => focusScanItem(it)}
                          disabled={!target}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.scanName}>🚻 {it.name ?? "WC"}</Text>
                          {!!it.address && (
                            <Text style={styles.scanLine}>📍 {it.address}</Text>
                          )}
                          {!!it.opening_hours && (
                            <Text style={styles.scanLine}>🕐 {it.opening_hours}</Text>
                          )}
                          {!!it.description && (
                            <Text style={styles.scanLine}>📝 {it.description}</Text>
                          )}
                          {target ? (
                            <View style={styles.scanGoRow}>
                              <Text style={styles.scanGo}>Chạm để xem trên bản đồ</Text>
                              <Chevron direction="right" size={11} color={colors.primary} />
                            </View>
                          ) : (
                            <Text style={styles.scanNoCoords}>Chưa có tọa độ</Text>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </>
            )}
          </BottomSheetScrollView>
        )}
      </BottomSheet>
    );
});

const styles = StyleSheet.create({
  pickerHeadWrap: { gap: spacing.sm, paddingBottom: spacing.sm },
  scroll: { flex: 1 },
  scrollContent: {
    padding: spacing.xl,
    gap: spacing.sm,
    flexGrow: 1,
    paddingBottom: spacing.xl * 2,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  tabs: {
    flexDirection: "row",
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    padding: 4,
    gap: 4,
    marginTop: spacing.xs,
  },
  tabBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    borderRadius: 999,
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
  applyAreaWrap: { marginTop: spacing.sm },
  sectionDivider: {
    height: 1,
    backgroundColor: colors.line,
    marginTop: spacing.md,
  },
  group: {
    marginTop: spacing.md,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  groupSub: {
    marginTop: 4,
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
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minWidth: 0,
    gap: 8,
  },
  disabled: { opacity: 0.5 },
  selectText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.ink,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 20,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  placeholder: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  clear: { color: colors.error, fontSize: 14, lineHeight: 20, fontFamily: fonts.semiBold },
  clearRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.xs,
    minHeight: 44,
    alignSelf: "flex-start",
    paddingRight: spacing.md,
  },
  scanWrap: { marginTop: spacing.md },
  hint: { color: colors.muted, fontSize: 12, marginTop: spacing.xs },
  scanBox: { marginTop: spacing.sm, gap: spacing.sm },
  scanTitle: {
    fontSize: 14,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  scanEmpty: { color: colors.body, fontSize: 14, lineHeight: 20 },
  scanItem: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
    borderRadius: 20,
    padding: spacing.lg,
    gap: 4,
    minWidth: 0,
  },
  scanName: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
    flexShrink: 1,
  },
  scanLine: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.body,
    fontSize: 14,
    lineHeight: 20,
    flexShrink: 1,
  },
  scanItemNoCoords: { opacity: 0.7 },
  scanGoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  scanGo: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.primary,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  scanNoCoords: { color: colors.muted, fontSize: 12, marginTop: 4 },
  pickerHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minWidth: 0,
  },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 44,
    paddingRight: 8,
    flexShrink: 0,
  },
  back: {
    color: colors.primaryDark,
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
  },
  input: {
    includeFontPadding: false,
    textAlignVertical: "center",
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.ink,
    minHeight: 52,
  },
  row: {
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    minHeight: 48,
    justifyContent: "center",
  },
  rowText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.ink,
  },
  // Picker tỉnh/xã: list lấp đầy sheet; padding ngang + tai thỏ nằm trong
  // contentContainerStyle (xem chỗ render) để header cuộn chung với list.
  pickerList: { flex: 1 },
  pickerListPad: { flexGrow: 1, paddingTop: spacing.xl },
  pickerEmpty: {
    color: colors.muted,
    fontSize: 14,
    textAlign: "center",
    marginTop: spacing.xl,
  },
  chips: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  chip: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: 999,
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
  error: { color: colors.error, marginTop: spacing.sm },
  applyWrap: { marginTop: spacing.lg },
  clearAllWrap: { marginTop: spacing.sm },
});
