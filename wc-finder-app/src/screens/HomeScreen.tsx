import { useMemo, useRef } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import MapLibreGL from "@maplibre/maplibre-react-native";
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

// Free demo tiles, no API key needed for dev.
const STYLE_URL = "https://demotiles.maplibre.org/style.json";

// TEMP-DIAG: isolate native Fabric crash (Map vs BottomSheet).
const SHOW_SHEETS = false;
// TEMP-DIAG2: isolate MapView vs annotations.
const SHOW_PINS = true;
// TEMP-DIAG3: "you" dot only (no toilet pins).
const SHOW_TOILET_PINS = false;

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
  const cameraRef = useRef<MapLibreGL.CameraRef>(null);
  const listSnaps = useMemo(() => ["25%", "55%"], []);
  const toilets: NearbyToilet[] = data?.items ?? [];

  const recenter = () => {
    const target = userLocation ?? center;
    if (!target) return;
    cameraRef.current?.setCamera({
      centerCoordinate: [target.longitude, target.latitude],
      zoomLevel: 15,
      animationDuration: 500,
    });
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
      <MapLibreGL.MapView
        style={styles.map}
        mapStyle={STYLE_URL}
        onRegionDidChange={(f) => {
          const [lng, lat] = f.geometry.coordinates as [number, number];
          setCenter({ latitude: lat, longitude: lng });
        }}
      >
        <MapLibreGL.Camera
          ref={cameraRef}
          defaultSettings={{
            centerCoordinate: [center.longitude, center.latitude],
            zoomLevel: 15,
          }}
        />
        {SHOW_PINS && userLocation && (
          <MapLibreGL.PointAnnotation
            id="you"
            coordinate={[userLocation.longitude, userLocation.latitude]}
          >
            <View style={styles.you} />
          </MapLibreGL.PointAnnotation>
        )}
        {SHOW_PINS &&
          SHOW_TOILET_PINS &&
          toilets.map((t) => (
          <MapLibreGL.PointAnnotation
            key={t.id}
            id={t.id}
            coordinate={[t.longitude, t.latitude]}
            onSelected={() => {
              select(t);
              listRef.current?.snapToIndex(1);
            }}
            onDeselected={() => select(null)}
          >
            <ToiletMarker toilet={t} selected={selected?.id === t.id} />
          </MapLibreGL.PointAnnotation>
        ))}
      </MapLibreGL.MapView>

      <View style={[styles.topbar, { paddingTop: insets.top + spacing.sm }]}>
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.search}
          onPress={() => navigation.navigate("Search")}
        >
          <Text style={styles.searchGlyph}>🔍</Text>
          <Text style={styles.searchText}>Tìm kiếm nhà vệ sinh gần bạn</Text>
        </TouchableOpacity>
        <View style={styles.chips}>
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
    left: 0,
    right: 0,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
  },
  searchGlyph: { fontSize: 14 },
  searchText: { color: colors.muted, fontSize: 12 },
  chips: { flexDirection: "row", gap: spacing.sm },
  chip: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 10, color: colors.ink },
  chipTextOn: { color: "#ffffff", fontWeight: "700" },
  filterBtn: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.line,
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
