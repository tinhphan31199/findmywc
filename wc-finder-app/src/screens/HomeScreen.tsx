import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from "react-native-maps";
import BottomSheet, { BottomSheetFlatList } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  AddressSearchSheet,
  type AddressPick,
} from "../components/AddressSearchSheet";
import { FilterSheet } from "../components/FilterSheet";
import { PlaceCard } from "../components/PlaceCard";
import { ToiletMarker } from "../components/ToiletMarker";
import { useLocation } from "../hooks/useLocation";
import { useNearbyToilets } from "../hooks/useNearbyToilets";
import { useRoute } from "../hooks/useRoute";
import type { RootStackParamList } from "../navigation/types";
import { useFavorites } from "../stores/favorites";
import { useHistory } from "../stores/history";
import { useSettings } from "../stores/settings";
import { useMapStore } from "../stores/mapStore";
import { colors, fonts, spacing } from "../theme";
import { formatDistance, formatWalking } from "../utils/format";
import type { NearbyToilet } from "../types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

// ~zoom 15 Google Maps.
const DELTA = 0.012;
const MIN_ZOOM = 10;
const MAX_ZOOM = 20;
// Kéo map dưới ngưỡng này thì giữ nguyên query center -> không fetch.
// Tránh fetch liên tục khi dịch chuyển nhẹ; chỉ fetch khi kéo xa hẳn.
const MIN_FETCH_DISTANCE_M = 500;

function distanceMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const R = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Pen Home: map + search controls + bottom sheet list + toilet pins.
const SHOW_SHEETS = true;
const SHOW_PINS = true;
const SHOW_TOILET_PINS = true;

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const locationState = useLocation();
  const {
    items: toilets,
    total,
    isLoading,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useNearbyToilets();
  const center = useMapStore((s) => s.center);
  const userLocation = useMapStore((s) => s.userLocation);
  const selected = useMapStore((s) => s.selected);
  const select = useMapStore((s) => s.select);
  const setCenter = useMapStore((s) => s.setCenter);
  const filters = useMapStore((s) => s.filters);
  const setFilters = useMapStore((s) => s.setFilters);
  const resetFilters = useMapStore((s) => s.resetFilters);
  const defaultRadius = useSettings((s) => s.defaultRadius);
  const toggleFav = useFavorites((s) => s.toggle);
  const hasFav = useFavorites((s) => s.has);

  const listRef = useRef<BottomSheet>(null);
  const filterRef = useRef<BottomSheet>(null);
  const mapRef = useRef<MapView>(null);
  const listSnaps = useMemo(() => ["25%", "55%"], []);
  const area = useMapStore((s) => s.area);
  const areaKey = area ? `${area.latitude},${area.longitude}` : null;
  const focus = useMapStore((s) => s.focus);
  const focusSeq = useMapStore((s) => s.focusSeq);
  const clearFocus = useMapStore((s) => s.clearFocus);
  const focusOn = useMapStore((s) => s.focusOn);
  const [addrOpen, setAddrOpen] = useState(false);

  // Điểm bắt đầu lộ trình: GPS nếu có, không thì tâm bản đồ lúc bấm chọn.
  // Snapshot theo lần chọn (không bám center live) để fit camera
  // không làm đổi origin -> refetch vòng lặp.
  const selectedId = selected?.id;
  const routeOrigin = useMemo(
    () => userLocation ?? center,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedId, userLocation],
  );
  const dest = selected
    ? { latitude: selected.latitude, longitude: selected.longitude }
    : null;
  const route = useRoute(routeOrigin, dest);

  // Route về là ôm cả đường đi vào khung hình (trừ hao topbar + sheet).
  // Guard selected: tránh fit theo data cũ của marker đã bỏ chọn.
  // Chỉ fit 1 lần mỗi lượt chọn: GPS trôi sẽ refetch route (key theo
  // origin) nhưng không giật camera liên tục.
  const fittedId = useRef<string | null>(null);
  useEffect(() => {
    if (!selected) {
      fittedId.current = null;
      return;
    }
    if (fittedId.current === selected.id) return;
    const coords = route.data?.coords;
    if (!coords || coords.length < 2) return;
    const last = coords[coords.length - 1];
    const same =
      Math.abs(last.latitude - selected.latitude) < 0.0002 &&
      Math.abs(last.longitude - selected.longitude) < 0.0002;
    if (!same) return;
    fittedId.current = selected.id;
    mapRef.current?.fitToCoordinates(coords, {
      edgePadding: { top: 150, right: 50, bottom: 340, left: 50 },
      animated: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.data, selected]);

  // Fly to picked area: animate camera + move query center (nearby reloads).
  useEffect(() => {
    if (!area) return;
    mapRef.current?.animateCamera(
      {
        center: { latitude: area.latitude, longitude: area.longitude },
        zoom: 14,
      },
      { duration: 800 },
    );
    setCenter({ latitude: area.latitude, longitude: area.longitude });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey]);

  // WC đang focus có trùng với pin nearby không (theo id hoặc ~30m).
  // Trùng -> highlight pin đó; không trùng -> vẽ pin focus riêng.
  const isNearFocus = (
    t: { latitude: number; longitude: number },
    f: { latitude: number; longitude: number },
  ) =>
    Math.abs(t.latitude - f.latitude) < 0.0003 &&
    Math.abs(t.longitude - f.longitude) < 0.0003;
  const focusMatch = focus
    ? toilets.find(
        (t) => (focus.id != null && t.id === focus.id) || isNearFocus(t, focus),
      )
    : undefined;
  // Focus a single WC (e.g. tapped in AI scan results): center camera on it.
  useEffect(() => {
    if (!focus || focusSeq === 0) return;
    mapRef.current?.animateCamera(
      {
        center: { latitude: focus.latitude, longitude: focus.longitude },
        zoom: 16,
      },
      { duration: 800 },
    );
    setCenter({ latitude: focus.latitude, longitude: focus.longitude });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSeq]);

  const recenter = () => {
    const target = userLocation ?? center;
    if (!target) return;
    // Đồng bộ query center để list nearby reload theo vị trí GPS.
    setCenter({ latitude: target.latitude, longitude: target.longitude });
    mapRef.current?.animateCamera(
      {
        center: { latitude: target.latitude, longitude: target.longitude },
        zoom: 15,
      },
      { duration: 500 },
    );
  };

  // initialRegion của MapView chỉ ăn 1 lần lúc mount, trong khi GPS tươi
  // thường về sau -> tự bay camera tới GPS lần đầu có, không bắt user
  // bấm recenter tay.
  const firstFix = useRef(false);
  useEffect(() => {
    if (!userLocation || firstFix.current) return;
    firstFix.current = true;
    mapRef.current?.animateCamera(
      {
        center: {
          latitude: userLocation.latitude,
          longitude: userLocation.longitude,
        },
        zoom: 15,
      },
      { duration: 800 },
    );
  }, [userLocation]);

  // WC tìm bằng AI theo địa chỉ -> focus đúng điểm đó trên bản đồ.
  // setCenter lái nearby query, focusOn lái camera (effect focusSeq).
  // Truyền id (nếu có) để highlight đúng pin nearby khi trùng (~30m).
  const pickAddress = (pick: AddressPick) => {
    const coords = { latitude: pick.latitude, longitude: pick.longitude };
    setCenter(coords);
    focusOn({ ...coords, id: pick.id ?? undefined, name: pick.name ?? null });
    setAddrOpen(false);
    useHistory
      .getState()
      .log("search", `Tìm theo địa chỉ "${pick.name ?? "vị trí đã chọn"}"`);
  };

  // Bấm marker: vào thẳng màn chi tiết toilet.
  const handleMarkerPress = useCallback(
    (t: NearbyToilet) => {
      navigation.navigate("Detail", { id: t.id });
    },
    [navigation],
  );

  const zoomBy = async (delta: number) => {
    try {
      const cam = await mapRef.current?.getCamera();
      const cur = cam?.zoom ?? 15;
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cur + delta));
      mapRef.current?.animateCamera({ zoom: next }, { duration: 300 });
    } catch {
      // fail-soft: camera unavailable
    }
  };

  if (!center) {
    return (
      <View
        style={[
          styles.loading,
          {
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Đang lấy vị trí...</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        zoomEnabled
        zoomControlEnabled
        scrollEnabled
        pitchEnabled
        rotateEnabled
        minZoomLevel={MIN_ZOOM}
        maxZoomLevel={MAX_ZOOM}
        showsCompass={false}
        initialRegion={{
          latitude: center.latitude,
          longitude: center.longitude,
          latitudeDelta: DELTA,
          longitudeDelta: DELTA,
        }}
        onRegionChangeComplete={(r) => {
          const next = { latitude: r.latitude, longitude: r.longitude };
          // Lấy center mới nhất từ store (tránh closure cũ): dịch nhẹ thì
          // bỏ qua để không fetch, kéo xa hơn ngưỡng mới fetch.
          const prev = useMapStore.getState().center;
          if (prev && distanceMeters(prev, next) < MIN_FETCH_DISTANCE_M)
            return;
          setCenter(next);
        }}
        onPress={() => {
          clearFocus();
          select(null);
        }}
      >
        {SHOW_PINS && userLocation && (
          <UserDot
            latitude={userLocation.latitude}
            longitude={userLocation.longitude}
          />
        )}
        {SHOW_PINS &&
          SHOW_TOILET_PINS &&
          toilets.map((t) => (
            <ToiletPin
              key={t.id}
              toilet={t}
              selected={selected?.id === t.id}
              focused={focusMatch?.id === t.id}
              onSelect={handleMarkerPress}
            />
          ))}
        {/* Pin focus riêng khi WC được focus không có trong list nearby:
            icon to + xanh biển, nổi trên cùng. */}
        {SHOW_PINS && focus && !focusMatch && (
          <Marker
            coordinate={{
              latitude: focus.latitude,
              longitude: focus.longitude,
            }}
            zIndex={1000}
          >
            <View style={styles.focusWrap}>
              <View style={styles.focusPin}>
                <Text style={styles.focusPinText}>WC</Text>
              </View>
              {!!focus.name && (
                <View style={styles.focusLabel}>
                  <Text style={styles.focusLabelText} numberOfLines={1}>
                    {focus.name}
                  </Text>
                </View>
              )}
            </View>
          </Marker>
        )}
        {/* Đường đi GPS -> marker đang chọn: viền trắng + lõi xanh.
            Guard selected vì route.data cũ vẫn còn cache sau khi bỏ chọn. */}
        {selected && route.data && route.data.coords.length >= 2 && (
          <>
            <Polyline
              coordinates={route.data.coords}
              strokeWidth={9}
              strokeColor="rgba(255,255,255,0.95)"
              lineCap="round"
              lineJoin="round"
            />
            <Polyline
              coordinates={route.data.coords}
              strokeWidth={5}
              strokeColor={colors.primary}
              lineCap="round"
              lineJoin="round"
            />
          </>
        )}
      </MapView>

      <View
        style={[
          styles.topbar,
          {
            paddingTop: insets.top + 14,
            left: 14 + insets.left,
            right: 14 + insets.right,
          },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.search}
          onPress={() => navigation.navigate("Search")}
        >
          <Text style={styles.searchGlyph}>⌕</Text>
          <Text
            style={styles.searchText}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            Tìm kiếm nhà vệ sinh gần bạn
          </Text>
        </TouchableOpacity>
        <View style={styles.chips}>
          {area && (
            <Chip
              label={`📍 ${area.wardName ?? area.provinceName}`}
              on
              onPress={() => filterRef.current?.snapToIndex(0)}
            />
          )}
          <Chip
            label="Gần nhất"
            on={filters.sort === "distance"}
            onPress={() =>
              setFilters({
                sort: filters.sort === "distance" ? "smart" : "distance",
              })
            }
          />
          <Chip
            label="Miễn phí"
            on={!!filters.free_only}
            onPress={() =>
              setFilters({ free_only: filters.free_only ? undefined : true })
            }
          />
          <Chip
            label="Đang mở"
            on={!!filters.open_now}
            onPress={() =>
              setFilters({ open_now: filters.open_now ? undefined : true })
            }
          />
          {(filters.free_only ||
            filters.open_now ||
            filters.wheelchair ||
            filters.gender ||
            filters.sort !== "smart" ||
            filters.radius !== defaultRadius ||
            area) && (
            <TouchableOpacity
              style={styles.clearChip}
              onPress={() => resetFilters(defaultRadius)}
              activeOpacity={0.8}
              accessibilityLabel="Xóa bộ lọc"
            >
              <Text style={styles.clearChipText}>✕ Xóa lọc</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.filterBtn}
            onPress={() => filterRef.current?.snapToIndex(0)}
          >
            <Text style={styles.filterBtnText}>Lọc</Text>
          </TouchableOpacity>
        </View>
      </View>

      {locationState !== "GRANTED" && locationState !== "LOADING" && (
        <View
          style={[
            styles.locationBanner,
            {
              top: insets.top + 150,
              left: spacing.lg + insets.left,
              right: spacing.lg + insets.right,
            },
          ]}
        >
          <Text style={styles.bannerText}>
            Không thể xác định vị trí. Bạn có thể di chuyển bản đồ để tìm WC.
          </Text>
        </View>
      )}

      <View style={[styles.zoomCol, { right: spacing.lg + insets.right }]}>
        <TouchableOpacity
          style={[styles.zoomBtn, styles.zoomTop]}
          onPress={() => zoomBy(1)}
          activeOpacity={0.8}
          accessibilityLabel="Phóng to bản đồ"
        >
          <Text style={styles.zoomText}>＋</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.zoomBtn, styles.zoomBottom]}
          onPress={() => zoomBy(-1)}
          activeOpacity={0.8}
          accessibilityLabel="Thu nhỏ bản đồ"
        >
          <Text style={styles.zoomText}>－</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.gpsCol, { right: spacing.lg + insets.right }]}>
        <TouchableOpacity
          style={styles.fab}
          onPress={() => setAddrOpen(true)}
          activeOpacity={0.8}
          accessibilityLabel="Tìm WC theo địa chỉ"
        >
          <Text style={styles.fabText}>⌖</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.fab}
          onPress={recenter}
          activeOpacity={0.8}
          accessibilityLabel="Về vị trí hiện tại"
        >
          <Text style={styles.fabText}>◎</Text>
        </TouchableOpacity>
      </View>

      <AddressSearchSheet
        visible={addrOpen}
        onClose={() => setAddrOpen(false)}
        onPick={pickAddress}
      />

      {SHOW_SHEETS && (
        <BottomSheet ref={listRef} index={0} snapPoints={listSnaps}>
          {/* Tóm tắt đường đi tới marker đang chọn + nút xóa. */}
          {selected && (
            <View style={styles.routeBar}>
              {route.isLoading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : route.data && !route.data.fallback ? (
                <Text style={styles.routeText} numberOfLines={1}>
                  🚶 {formatWalking(route.data.durationSeconds / 60)} ·{" "}
                  {formatDistance(route.data.distanceMeters)} tới{" "}
                  {selected.name ?? "WC đã chọn"}
                  {!userLocation ? " (từ tâm bản đồ)" : ""}
                </Text>
              ) : route.data ? (
                <Text style={styles.routeText} numberOfLines={1}>
                  Đường đi tới {selected.name ?? "WC đã chọn"} (ngoại tuyến)
                </Text>
              ) : (
                <Text style={styles.routeText} numberOfLines={1}>
                  Bật GPS để xem đường đi tới {selected.name ?? "WC đã chọn"}
                </Text>
              )}
              <TouchableOpacity
                onPress={() => select(null)}
                hitSlop={10}
                accessibilityLabel="Xóa đường đi"
              >
                <Text style={styles.routeClose}>✕</Text>
              </TouchableOpacity>
            </View>
          )}
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>WC gần nhất ({total})</Text>
            {isLoading && <ActivityIndicator color={colors.primary} />}
          </View>
          {isError ? (
            <View style={styles.centerBox}>
              <Text style={styles.errorText}>Tải danh sách thất bại.</Text>
              <TouchableOpacity onPress={() => refetch()}>
                <Text style={styles.retryText}>Thử lại</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <BottomSheetFlatList
              data={toilets}
              keyExtractor={(t) => t.id}
              showsVerticalScrollIndicator={false}
              onEndReached={() => {
                if (hasNextPage && !isFetchingNextPage) fetchNextPage();
              }}
              onEndReachedThreshold={0.4}
              ListFooterComponent={
                isFetchingNextPage ? (
                  <ActivityIndicator
                    color={colors.primary}
                    style={styles.nextPage}
                  />
                ) : null
              }
              contentContainerStyle={[
                styles.listPad,
                {
                  paddingBottom: spacing.xl + insets.bottom,
                  paddingLeft: spacing.lg + insets.left,
                  paddingRight: spacing.lg + insets.right,
                },
              ]}
              ListEmptyComponent={
                !isLoading ? (
                  <View style={styles.centerBox}>
                    <Text style={styles.emptyText}>
                      Không thấy WC quanh đây. Kéo bản đồ hoặc nới khoảng cách.
                    </Text>
                  </View>
                ) : null
              }
              renderItem={({ item }) => (
                <View style={styles.cardWrap}>
                  <PlaceCard
                    toilet={item}
                    onPress={() =>
                      navigation.navigate("Detail", { id: item.id })
                    }
                    isFavorite={hasFav(item.id)}
                    onToggleFavorite={() => toggleFav(item)}
                  />
                </View>
              )}
            />
          )}
        </BottomSheet>
      )}

      {SHOW_SHEETS && (
        <FilterSheet
          ref={filterRef}
          onClose={() => filterRef.current?.close()}
        />
      )}
    </View>
  );
}

function Chip({
  label,
  on,
  onPress,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn]}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </TouchableOpacity>
  );
}

// Chấm GPS: memo + tracksViewChanges={false} để đứng yên tuyệt đối,
// không nhấp nháy khi state khác (select marker, mở sheet...) re-render.
const UserDot = memo(function UserDot({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  return (
    <Marker
      coordinate={{ latitude, longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={false}
    >
      <View style={styles.you} />
    </Marker>
  );
});

// Pin toilet: memo theo (toilet, selected, focused) nên bấm marker này
// chỉ vẽ lại đúng pin đó, các pin còn lại + chấm GPS giữ nguyên.
const ToiletPin = memo(function ToiletPin({
  toilet: t,
  selected,
  focused,
  onSelect,
}: {
  toilet: NearbyToilet;
  selected: boolean;
  focused: boolean;
  onSelect: (t: NearbyToilet) => void;
}) {
  return (
    <Marker
      coordinate={{ latitude: t.latitude, longitude: t.longitude }}
      // Marker chỉ là hình tròn 52x52: neo đúng tâm, không offset.
      anchor={{ x: 0.5, y: 0.5 }}
      onPress={() => onSelect(t)}
      onDeselect={() => useMapStore.getState().select(null)}
    >
      <ToiletMarker toilet={t} selected={selected} focused={focused} />
    </Marker>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  loading: {
    flex: 1,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  loadingText: { color: colors.body },
  map: { flex: 1 },
  you: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: "#ffffff",
  },
  focusWrap: { alignItems: "center", maxWidth: 200 },
  focusPin: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.seaBlue,
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#0284c7",
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  focusPinText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    color: "#ffffff",
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    fontSize: 14,
    lineHeight: 20,
  },
  focusLabel: {
    marginTop: 4,
    backgroundColor: "#ffffff",
    borderWidth: 2,
    borderColor: colors.seaBlue,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  focusLabelText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.seaBlue,
  },
  topbar: {
    position: "absolute",
    top: 0,
    left: 14,
    right: 14,
    gap: 10,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.canvas,
    borderRadius: 12,
    height: 40,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    minWidth: 0,
  },
  searchGlyph: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 16,
    lineHeight: 20,
    color: colors.muted,
    flexShrink: 0,
  },
  searchText: {
    fontFamily: fonts.regular,
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.muted,
    fontSize: 12,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  chips: { flexDirection: "row", gap: 7, flexWrap: "wrap", minWidth: 0 },
  chip: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 12,
    flexShrink: 0,
    shadowColor: "#16345a",
    shadowOpacity: 0.09,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  chipOn: { backgroundColor: colors.primary },
  chipText: {
    fontFamily: fonts.regular,
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 10,
    color: colors.ink,
  },
  chipTextOn: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: "#ffffff",
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  filterBtn: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    justifyContent: "center",
    flexShrink: 0,
    shadowColor: "#16345a",
    shadowOpacity: 0.09,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  filterBtnText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    fontSize: 10,
  },
  clearChip: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.danger,
    paddingVertical: 7,
    paddingHorizontal: 12,
    flexShrink: 0,
  },
  clearChipText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 10,
    color: colors.danger,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  locationBanner: {
    position: "absolute",
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: "#fefce8",
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#fde68a",
  },
  bannerText: {
    includeFontPadding: false,
    color: colors.body,
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
  },
  // Cụm nút phải: nhập địa chỉ (⌖) + GPS (◎), safe-area right bọc ngoài.
  gpsCol: {
    position: "absolute",
    right: spacing.lg,
    bottom: "28%",
    gap: 10,
    alignItems: "center",
  },
  fab: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  fabText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 22,
    lineHeight: 26,
    color: colors.ink,
  },
  zoomCol: {
    position: "absolute",
    right: spacing.lg,
    bottom: "45%",
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    // Không overflow hidden ở đây: Android cắt bóng elevation, iOS thì
    // không có shadow* sẽ phẳng lì. Bo góc từng nút con thay vì clip cha.
    shadowColor: "#16345a",
    shadowOpacity: 0.09,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  zoomBtn: {
    width: 48,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomTop: {
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  zoomBottom: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  zoomText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "700",
    color: colors.ink,
  },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  routeBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
  },
  routeText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.primaryDark,
  },
  routeClose: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 14,
    lineHeight: 18,
    color: colors.primaryDark,
    fontWeight: "700",
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  listPad: {
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  cardWrap: {},
  centerBox: { padding: spacing.xl, alignItems: "center" },
  emptyText: { color: colors.body, textAlign: "center" },
  errorText: { color: colors.danger },
  retryText: {
    marginTop: spacing.sm,
    color: colors.primary,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  nextPage: { paddingVertical: spacing.md },
});
