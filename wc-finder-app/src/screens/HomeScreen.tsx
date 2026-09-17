import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, type Region } from "react-native-maps";
import BottomSheet, { BottomSheetFlatList } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  AddressSearchSheet,
  type AddressPick,
} from "../components/AddressSearchSheet";
import { FilterSheet } from "../components/FilterSheet";
import { PlaceRow } from "../components/PlaceRow";
import { ToiletPin, UserDot } from "../components/home/HomePins";
import { ToiletGlyph } from "../components/icons";
import { ClusterMarker } from "../components/home/ClusterMarker";
import { useClusters } from "../hooks/useClusters";
import { distanceMeters } from "../utils/distance";
import { useLocation } from "../hooks/useLocation";
import { useNearbyToilets } from "../hooks/useNearbyToilets";
import { useRoute } from "../hooks/useRoute";
import type { RootStackParamList } from "../navigation/types";
import { useHistory } from "../stores/history";
import { useSettings } from "../stores/settings";
import { useMapStore } from "../stores/mapStore";
import { colors, fonts, kawaiiMapStyle, spacing } from "../theme";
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

  const listRef = useRef<BottomSheet>(null);
  const filterRef = useRef<BottomSheet>(null);
  const addrRef = useRef<BottomSheet>(null);
  const mapRef = useRef<MapView>(null);
  const listSnaps = useMemo(() => ["25%", "55%"], []);
  const area = useMapStore((s) => s.area);
  const areaKey = area ? `${area.latitude},${area.longitude}` : null;
  const focus = useMapStore((s) => s.focus);
  const focusSeq = useMapStore((s) => s.focusSeq);
  const clearFocus = useMapStore((s) => s.clearFocus);
  const focusOn = useMapStore((s) => s.focusOn);

  // Số bộ lọc đang bật: hiện badge trên nút Lọc để user luôn thấy state.
  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filters.free_only) n += 1;
    if (filters.open_now) n += 1;
    if (filters.wheelchair) n += 1;
    if (filters.gender) n += 1;
    if (filters.sort !== "smart") n += 1;
    if (filters.radius !== defaultRadius) n += 1;
    if (area) n += 1;
    return n;
  }, [filters, area, defaultRadius]);

  // Empty-state CTA: nới rộng bán kính tối đa thay vì bắt user mò Filter.
  const widenSearch = useCallback(() => {
    setFilters({ radius: 5000 });
  }, [setFilters]);

  // Điểm bắt đầu lộ trình: GPS nếu có, không thì tâm bản đồ lúc bấm chọn.
  // Snapshot theo lần chọn (không bám center live) để fit camera
  // không làm đổi origin -> refetch vòng lặp.
  const selectedId = selected?.id;
  // Specbuild §1: renderItem ổn định + row memo — bấm marker,
  // kéo route, đổi filter UI không render lại hàng trăm row.
  const renderPlaceRow = useCallback(
    ({ item }: { item: NearbyToilet }) => <PlaceRow toilet={item} />,
    [],
  );
  const routeOrigin = useMemo(
    () => userLocation ?? center,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedId, userLocation],
  );
  const dest = selected
    ? { latitude: selected.latitude, longitude: selected.longitude }
    : null;
  const route = useRoute(routeOrigin, dest);

  // P2: clustering — map chỉ vẽ cluster/pin trong viewport.
  // List vẫn đầy đủ (phân trang), map gom 500 gần nhất thành cụm.
  const visiblePins = useMemo(() => toilets.slice(0, 500), [toilets]);
  const [region, setRegion] = useState<Region | null>(null);
  const { clusters, getExpansionZoom } = useClusters(visiblePins, region);
  const handleClusterPress = useCallback(
    (clusterId: number, latitude: number, longitude: number) => {
      const zoom = getExpansionZoom(clusterId);
      const delta = Math.max(360 / Math.pow(2, zoom), 0.002);
      mapRef.current?.animateToRegion(
        { latitude, longitude, latitudeDelta: delta, longitudeDelta: delta },
        300,
      );
    },
    [getExpansionZoom],
  );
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
    addrRef.current?.close();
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
        <View style={styles.loadingTile}>
          <ToiletGlyph size={72} />
        </View>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Đang tìm vị trí của bạn...</Text>
        <Text style={styles.loadingSub}>Chuẩn bị bản đồ toy 🗺️</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        customMapStyle={kawaiiMapStyle}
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
          setRegion(r);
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
          clusters.map((c) =>
            c.kind === "cluster" ? (
              <ClusterMarker
                key={`c-${c.id}`}
                latitude={c.latitude}
                longitude={c.longitude}
                count={c.count}
                onPress={() => handleClusterPress(c.id, c.latitude, c.longitude)}
              />
            ) : (
              <ToiletPin
                key={c.toilet.id}
                toilet={c.toilet}
                selected={selected?.id === c.toilet.id}
                focused={focusMatch?.id === c.toilet.id}
                onSelect={handleMarkerPress}
              />
            ),
          )}
        {/* Pin focus riêng khi WC được focus không có trong list nearby:
            icon to + xanh biển, nổi trên cùng. */}
        {SHOW_PINS && focus && !focusMatch && (
          <Marker
            coordinate={{
              latitude: focus.latitude,
              longitude: focus.longitude,
            }}
            zIndex={1000}
            // Có id (kết quả AI trùng DB) -> vào thẳng chi tiết;
            // không thì chạm để tắt focus (fallback MapView onPress).
            onPress={() => {
              if (focus.id) navigation.navigate("Detail", { id: focus.id });
              else clearFocus();
            }}
          >
            <View style={styles.focusWrap}>
              <View style={styles.focusPin}>
                <ToiletGlyph size={32} color="#FFFFFF" fill="transparent" />
              </View>
              <View style={styles.ground} />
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
              left: 16 + insets.left,
              right: 16 + insets.right,
            },
          ]}
      >
        <View style={styles.search}>
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.searchMain}
            onPress={() => navigation.navigate("Search")}
            accessibilityLabel="Tìm kiếm nhà vệ sinh"
          >
            <Text style={styles.searchGlyph}>⌕</Text>
            <Text
              style={styles.searchText}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              Tìm WC sạch gần bạn 🚻
            </Text>
          </TouchableOpacity>
          <View style={styles.searchDiv} />
          <TouchableOpacity
            style={styles.searchScan}
            onPress={() => addrRef.current?.snapToIndex(0)}
            activeOpacity={0.8}
            accessibilityLabel="Tìm WC theo địa chỉ"
          >
            <Text style={styles.searchScanText}>⌖</Text>
          </TouchableOpacity>
        </View>
        {/* Hàng lọc: chips cuộn ngang + nút Lọc ghim cố định bên phải. */}
        <View style={styles.chipRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            keyboardShouldPersistTaps="handled"
            style={styles.chipScroll}
          >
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
          </ScrollView>
          <TouchableOpacity
            style={styles.filterBtn}
            onPress={() => filterRef.current?.snapToIndex(0)}
            accessibilityLabel={`Lọc${activeFilterCount > 0 ? `, ${activeFilterCount} đang bật` : ""}`}
          >
            <Text style={styles.filterBtnText}>⚙</Text>
            {activeFilterCount > 0 && (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
              </View>
            )}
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
          <Text style={styles.bannerEmoji}>📡</Text>
          <Text style={styles.bannerText}>
            Chưa có GPS — kéo bản đồ để khám phá, hoặc bật vị trí để tìm WC quanh bạn.
          </Text>
          <TouchableOpacity
            style={styles.bannerBtn}
            onPress={() => Linking.openSettings()}
            activeOpacity={0.8}
          >
            <Text style={styles.bannerBtnText}>Bật GPS</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Rail điều khiển bản đồ: gom zoom + GPS thành 1 cụm duy nhất. */}
      <View style={[styles.rail, { right: spacing.lg + insets.right }]}>
        <TouchableOpacity
          style={styles.railBtn}
          onPress={() => zoomBy(1)}
          activeOpacity={0.8}
          accessibilityLabel="Phóng to bản đồ"
        >
          <Text style={styles.railText}>＋</Text>
        </TouchableOpacity>
        <View style={styles.railDiv} />
        <TouchableOpacity
          style={styles.railBtn}
          onPress={() => zoomBy(-1)}
          activeOpacity={0.8}
          accessibilityLabel="Thu nhỏ bản đồ"
        >
          <Text style={styles.railText}>－</Text>
        </TouchableOpacity>
        <View style={styles.railDiv} />
        <TouchableOpacity
          style={[styles.railBtn, styles.railGps]}
          onPress={recenter}
          activeOpacity={0.8}
          accessibilityLabel="Về vị trí hiện tại"
        >
          <Text style={styles.railGpsText}>◎</Text>
        </TouchableOpacity>
      </View>

      {SHOW_SHEETS && (
        <BottomSheet
          ref={listRef}
          index={0}
          snapPoints={listSnaps}
          backgroundStyle={styles.sheetBg}
          handleIndicatorStyle={styles.sheetHandle}
        >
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
                style={styles.routeDismiss}
                accessibilityLabel="Xóa đường đi"
              >
                <Text style={styles.routeClose}>✕</Text>
              </TouchableOpacity>
            </View>
          )}
          <View style={styles.sheetHead}>
            <ToiletGlyph size={24} />
            <Text style={styles.sheetTitle}>WC gần bạn</Text>
            <View style={styles.countBubble}>
              <Text style={styles.countText}>{total}</Text>
            </View>
            {isLoading && <ActivityIndicator color={colors.primary} />}
          </View>
          {isError ? (
            <View style={styles.stateBox}>
              <View style={styles.stateTile}>
                <Text style={styles.stateEmoji}>🛠️</Text>
              </View>
              <Text style={styles.stateTitle}>Ối, tải thất bại!</Text>
              <Text style={styles.stateDesc}>
                Kiểm tra mạng rồi thử lại nhé.
              </Text>
              <TouchableOpacity onPress={() => refetch()} style={styles.stateBtn} activeOpacity={0.85}>
                <Text style={styles.stateBtnText}>Thử lại</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <BottomSheetFlatList
              data={toilets}
              keyExtractor={(t) => t.id}
              showsVerticalScrollIndicator={false}
              removeClippedSubviews
              maxToRenderPerBatch={10}
              windowSize={7}
              initialNumToRender={10}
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
                  <View style={styles.stateBox}>
                    <View style={styles.stateTile}>
                      <ToiletGlyph size={56} />
                    </View>
                    <Text style={styles.stateTitle}>Chưa thấy WC quanh đây 🗺️</Text>
                    <Text style={styles.stateDesc}>
                      Kéo bản đồ đi xa hơn, hoặc nới rộng phạm vi tìm kiếm.
                    </Text>
                    <TouchableOpacity onPress={widenSearch} style={styles.stateBtn} activeOpacity={0.85}>
                      <Text style={styles.stateBtnText}>Nới rộng 5km</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => resetFilters(defaultRadius)} hitSlop={8}>
                      <Text style={styles.stateGhost}>Xóa hết bộ lọc</Text>
                    </TouchableOpacity>
                  </View>
                ) : null
              }
              renderItem={renderPlaceRow}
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

      {/* Sheet địa chỉ: mount sau sheet list để nổi lên trên,
          nhưng vẫn trong Home nên BottomNav bên dưới còn thấy được. */}
      <AddressSearchSheet
        ref={addrRef}
        onClose={() => addrRef.current?.close()}
        onPick={pickAddress}
      />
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  loading: {
    flex: 1,
    backgroundColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  loadingTile: {
    width: 104,
    height: 104,
    borderRadius: 36,
    backgroundColor: "#FFFFFF",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
    shadowColor: "#087F83",
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  loadingText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  loadingSub: { fontSize: 14, lineHeight: 20, fontFamily: fonts.regular, color: colors.body },
  map: { flex: 1 },
  focusWrap: { alignItems: "center", width: 200 },
  // Focus toy: thân deep teal + emoji trắng + viền sticker + bóng đổ,
  // cùng họ với ToiletMarker nhưng đảo màu để nổi bật nhất bản đồ.
  focusPin: {
    width: 60,
    height: 60,
    borderRadius: 22,
    backgroundColor: colors.primaryDark,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#087F83",
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 8,
  },
  ground: {
    marginTop: 2,
    width: 40,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(6,95,99,0.2)",
  },
  focusLabel: {
    marginTop: 4,
    backgroundColor: "#ffffff",
    borderWidth: 2,
    borderColor: colors.seaBlue,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    maxWidth: 200,
  },
  focusLabelText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.seaBlue,
  },
  topbar: {
    position: "absolute",
    top: 0,
    left: 16,
    right: 16,
    gap: 12,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    height: 52,
    paddingLeft: spacing.lg,
    paddingRight: 6,
    gap: spacing.sm,
    minWidth: 0,
    borderWidth: 1,
    borderColor: "#D9ECEA",
    shadowColor: "#087F83",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  searchMain: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 44,
  },
  searchDiv: { width: 1, height: 24, backgroundColor: "#D9ECEA" },
  // Nút quét địa chỉ ghim trong search: khám phá được, khỏi mò FAB.
  searchScan: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: "rgba(25,184,176,0.3)",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  searchScanText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 18,
    lineHeight: 22,
    color: colors.primaryDark,
  },
  searchGlyph: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 18,
    lineHeight: 22,
    color: colors.primary,
    flexShrink: 0,
  },
  searchText: {
    fontFamily: fonts.medium,
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.muted,
    fontSize: 14,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  // Hàng lọc: scroll co giãn + nút Lọc ghim phải luôn thấy được.
  chipRow: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  chipScroll: { flex: 1, minWidth: 0, flexShrink: 1 },
  chips: {
    flexDirection: "row",
    gap: 8,
    minWidth: 0,
    paddingRight: 4,
    alignItems: "center",
  },
  chip: {
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: "center",
    flexShrink: 0,
    borderWidth: 1,
    borderColor: "#D9ECEA",
    shadowColor: "#087F83",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  chipOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  chipText: {
    fontFamily: fonts.semiBold,
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    lineHeight: 18,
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
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
    minHeight: 44,
    justifyContent: "center",
    flexShrink: 0,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    shadowColor: "#087F83",
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  filterBtnText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: "#FFFFFF",
    fontSize: 13,
    lineHeight: 18,
  },
  // Badge đếm filter đang bật: user luôn thấy state lọc.
  filterBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  filterBadgeText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  clearChip: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.danger,
    paddingVertical: 8,
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: "center",
    flexShrink: 0,
  },
  clearChipText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    color: colors.danger,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  locationBanner: {
    position: "absolute",
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: "#FFF6E3",
    borderRadius: 20,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#FFE3A3",
    shadowColor: "#087F83",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  bannerEmoji: { fontSize: 28 },
  bannerText: {
    includeFontPadding: false,
    flex: 1,
    minWidth: 0,
    color: colors.body,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
  },
  bannerBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: "center",
    flexShrink: 0,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
  },
  bannerBtnText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: "#FFFFFF",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  // Rail điều khiển bản đồ: 1 cụm duy nhất (zoom + GPS), bo từng
  // nút con để không cắt bóng elevation trên Android.
  rail: {
    position: "absolute",
    right: spacing.lg,
    bottom: "30%",
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D9ECEA",
    shadowColor: "#087F83",
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  railBtn: {
    width: 52,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  railDiv: {
    height: 1,
    marginHorizontal: 12,
    backgroundColor: "#D9ECEA",
  },
  railText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "700",
    color: colors.ink,
  },
  railGps: {
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  railGpsText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 22,
    lineHeight: 26,
    color: colors.primaryDark,
  },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  sheetBg: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  sheetHandle: {
    backgroundColor: "#BFEDEA",
    width: 48,
    height: 5,
  },
  countBubble: {
    backgroundColor: colors.accentSoft,
    borderRadius: 999,
    minWidth: 32,
    height: 28,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(25,184,176,0.25)",
  },
  countText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  routeBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    backgroundColor: "#DFF6F4",
    borderWidth: 1,
    borderColor: "rgba(25,184,176,0.25)",
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
  },
  routeText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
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
  // Vùng bấm 44pt: ôm vào padding của routeBar nên không phình layout.
  routeDismiss: {
    minWidth: 44,
    minHeight: 44,
    marginVertical: -8,
    marginRight: -8,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  listPad: {
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  // Trạng thái trong sheet: illustration tile + CTA (empty/error).
  stateBox: {
    padding: spacing.xl,
    alignItems: "center",
    gap: 12,
  },
  stateTile: {
    width: 96,
    height: 96,
    borderRadius: 34,
    backgroundColor: "#DFF6F4",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#087F83",
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  stateEmoji: { fontSize: 44 },
  stateTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  stateDesc: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  stateBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 52,
    paddingHorizontal: 32,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    marginTop: 4,
  },
  stateBtnText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  stateGhost: {
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    paddingVertical: 12,
    minHeight: 44,
    textAlignVertical: "center",
  },
  nextPage: { paddingVertical: spacing.md },
});
