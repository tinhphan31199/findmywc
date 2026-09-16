import { useEffect, useMemo, useRef } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import BottomSheet, { BottomSheetFlatList } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { FilterSheet } from "../components/FilterSheet";
import { PlaceCard } from "../components/PlaceCard";
import { ToiletMarker } from "../components/ToiletMarker";
import { useLocation } from "../hooks/useLocation";
import { useNearbyToilets } from "../hooks/useNearbyToilets";
import type { RootStackParamList } from "../navigation/types";
import { useFavorites } from "../stores/favorites";
import { useMapStore } from "../stores/mapStore";
import { colors, spacing } from "../theme";
import type { NearbyToilet } from "../types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

// ~zoom 15 Google Maps.
const DELTA = 0.012;
const MIN_ZOOM = 10;
const MAX_ZOOM = 20;

// Pen Home: map + search controls + bottom sheet list + toilet pins.
const SHOW_SHEETS = true;
const SHOW_PINS = true;
const SHOW_TOILET_PINS = true;

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const locationState = useLocation();
  const { data, isLoading, isError, refetch } = useNearbyToilets();
  const center = useMapStore((s) => s.center);
  const userLocation = useMapStore((s) => s.userLocation);
  const selected = useMapStore((s) => s.selected);
  const select = useMapStore((s) => s.select);
  const setCenter = useMapStore((s) => s.setCenter);
  const filters = useMapStore((s) => s.filters);
  const setFilters = useMapStore((s) => s.setFilters);
  const toggleFav = useFavorites((s) => s.toggle);
  const hasFav = useFavorites((s) => s.has);

  const listRef = useRef<BottomSheet>(null);
  const filterRef = useRef<BottomSheet>(null);
  const mapRef = useRef<MapView>(null);
  const listSnaps = useMemo(() => ["25%", "55%"], []);
  const toilets: NearbyToilet[] = data?.items ?? [];
  const area = useMapStore((s) => s.area);
  const areaKey = area ? `${area.latitude},${area.longitude}` : null;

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

  const recenter = () => {
    const target = userLocation ?? center;
    if (!target) return;
    mapRef.current?.animateCamera(
      {
        center: { latitude: target.latitude, longitude: target.longitude },
        zoom: 15,
      },
      { duration: 500 },
    );
  };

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
      <View style={styles.loading}>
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
        onRegionChangeComplete={(r) =>
          setCenter({ latitude: r.latitude, longitude: r.longitude })
        }
      >
        {SHOW_PINS && userLocation && (
          <Marker
            coordinate={{
              latitude: userLocation.latitude,
              longitude: userLocation.longitude,
            }}
            anchor={{ x: 0.5, y: 0.5 }}
          >
            <View style={styles.you} />
          </Marker>
        )}
        {SHOW_PINS &&
          SHOW_TOILET_PINS &&
          toilets.map((t) => (
          <Marker
            key={t.id}
            coordinate={{ latitude: t.latitude, longitude: t.longitude }}
            onPress={() => {
              select(t);
              listRef.current?.snapToIndex(1);
            }}
            onDeselect={() => select(null)}
          >
            <ToiletMarker toilet={t} selected={selected?.id === t.id} />
          </Marker>
        ))}
      </MapView>

      <View style={[styles.topbar, { paddingTop: insets.top + 14 }]}>
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.search}
          onPress={() => navigation.navigate("Search")}
        >
          <Text style={styles.searchGlyph}>⌕</Text>
          <Text style={styles.searchText}>Tìm kiếm nhà vệ sinh gần bạn</Text>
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
            on={filters.sort === "smart"}
            onPress={() =>
              setFilters({
                sort: filters.sort === "smart" ? "distance" : "smart",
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
          <TouchableOpacity
            style={styles.filterBtn}
            onPress={() => filterRef.current?.snapToIndex(0)}
          >
            <Text style={styles.filterBtnText}>Lọc</Text>
          </TouchableOpacity>
        </View>
      </View>

      {locationState !== "GRANTED" && locationState !== "LOADING" && (
        <View style={styles.locationBanner}>
          <Text style={styles.bannerText}>
            Không thể xác định vị trí. Bạn có thể di chuyển bản đồ để tìm WC.
          </Text>
        </View>
      )}

      <View style={styles.zoomCol}>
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

      <TouchableOpacity style={styles.fab} onPress={recenter}>
        <Text style={styles.fabText}>◎</Text>
      </TouchableOpacity>

      {SHOW_SHEETS && (
      <BottomSheet ref={listRef} index={0} snapPoints={listSnaps}>
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle}>
            WC gần nhất{data ? ` (${data.total})` : ""}
          </Text>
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
            contentContainerStyle={styles.listPad}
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
                  onPress={() => navigation.navigate("Detail", { id: item.id })}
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
        <FilterSheet ref={filterRef} onClose={() => filterRef.current?.close()} />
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
  },
  searchGlyph: { fontSize: 16, color: colors.muted },
  searchText: { color: colors.muted, fontSize: 12 },
  chips: { flexDirection: "row", gap: 7 },
  chip: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 12,
    shadowColor: "#16345a",
    shadowOpacity: 0.09,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  chipOn: { backgroundColor: colors.primary },
  chipText: { fontSize: 10, color: colors.ink },
  chipTextOn: { color: "#ffffff", fontWeight: "700" },
  filterBtn: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    justifyContent: "center",
    shadowColor: "#16345a",
    shadowOpacity: 0.09,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  filterBtnText: { fontWeight: "700", color: colors.ink, fontSize: 10 },
  locationBanner: {
    position: "absolute",
    top: 150,
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: "#fefce8",
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#fde68a",
  },
  bannerText: { color: colors.body, fontSize: 13, textAlign: "center" },
  fab: {
    position: "absolute",
    right: spacing.lg,
    bottom: "28%",
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  fabText: { fontSize: 22, color: colors.ink },
  zoomCol: {
    position: "absolute",
    right: spacing.lg,
    bottom: "36%",
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: "hidden",
    elevation: 3,
  },
  zoomBtn: {
    width: 48,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomTop: { borderBottomWidth: 1, borderBottomColor: colors.line },
  zoomBottom: {},
  zoomText: { fontSize: 20, fontWeight: "700", color: colors.ink },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  sheetTitle: { fontSize: 17, fontWeight: "800", color: colors.ink },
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
  },
});
