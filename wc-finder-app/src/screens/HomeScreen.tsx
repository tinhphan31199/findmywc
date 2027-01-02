import { useCallback, useMemo } from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { BOTTOM_NAV_HEIGHT } from "../components/BottomNav";
import { CityOverviewView } from "../components/home/CityOverviewView";
import { useLocation } from "../hooks/useLocation";
import { useNearbyToilets } from "../hooks/useNearbyToilets";
import type { RootStackParamList } from "../navigation/types";
import { overviewStatsQueryKey, statsApi } from "../services/stats";
import { userApi } from "../services/user";
import { useConnectivity } from "../stores/connectivity";
import { useFavorites } from "../stores/favorites";
import { useHistory } from "../stores/history";
import { useMapStore } from "../stores/mapStore";
import { useOffline } from "../stores/offline";
import { useSession } from "../stores/session";
import { favoritePostcards, formatCitySticker } from "../utils/cityOverview";
import { requireLogin } from "../utils/requireAuth";
import { clearPendingAuthAction } from "../utils/authFlow";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const navClear = BOTTOM_NAV_HEIGHT + Math.max(insets.bottom, 8);
  const { width: windowW } = useWindowDimensions();
  const navigation = useNavigation<Nav>();
  const focusedScreen = useIsFocused();
  const activeHome = useSession((s) => s.activeTab === "home");

  useLocation(activeHome && focusedScreen);

  const { total, isLoading, isError, dataUpdatedAt, place, offline } =
    useNearbyToilets();

  const online = useConnectivity((s) => s.online);
  const downloading = useOffline((s) => s.downloading);
  const downloadProgress = useOffline((s) => s.downloadProgress);
  const savedCount = useOffline((s) => Object.keys(s.toilets).length);
  const offlineHydrated = useOffline((s) => s.hydrated);
  const lastDownload = useOffline((s) => s.lastDownload);
  const favoriteItems = useFavorites((s) => s.items);
  const favoriteLoaded = useFavorites((s) => s.loaded);
  const historyItems = useHistory((s) => s.items);
  const historyLoaded = useHistory((s) => s.loaded);
  const signedIn = useSession((s) => s.signedIn);
  const userId = useSession((s) => s.userId);
  const area = useMapStore((s) => s.area);
  const radiusMeters = useMapStore((s) => s.filters.radius);

  const statsQuery = useQuery({
    queryKey: overviewStatsQueryKey,
    queryFn: () => statsApi.overview(),
    staleTime: 5 * 60_000,
  });
  const meStatsQuery = useQuery({
    queryKey: ["me-stats", userId],
    queryFn: () => userApi.stats(),
    staleTime: 60_000,
    enabled: signedIn,
  });

  const statsLoading =
    statsQuery.data == null &&
    (statsQuery.isLoading || statsQuery.isFetching);
  const statsError =
    statsQuery.data == null && statsQuery.isError && !statsQuery.isFetching;
  const statsUpdatedAt =
    statsQuery.data != null && statsQuery.dataUpdatedAt > 0
      ? statsQuery.dataUpdatedAt
      : null;

  const hasNearbyData = dataUpdatedAt > 0;
  const nearbyCount = hasNearbyData ? total : null;
  const nearbyLoading = isLoading && !hasNearbyData;
  const nearbyError = isError && !hasNearbyData;
  const nearbyUpdatedAt = hasNearbyData ? dataUpdatedAt : null;

  const favoriteNames = useMemo(
    () => favoritePostcards(favoriteItems),
    [favoriteItems],
  );
  const locationLabel = useMemo(
    () =>
      formatCitySticker(
        area?.provinceName?.trim() || place?.address?.trim() || null,
      ),
    [area?.provinceName, place?.address],
  );

  const meStats = meStatsQuery.data;
  const journeyLoading =
    signedIn &&
    meStats == null &&
    (meStatsQuery.isLoading || meStatsQuery.isFetching);
  const journeyError =
    signedIn &&
    meStats == null &&
    meStatsQuery.isError &&
    !meStatsQuery.isFetching;
  const journeyContributions = meStats
    ? (meStats.gamification?.contributions ?? meStats.contributions ?? null)
    : null;

  const openNearby = useCallback(
    () => navigation.navigate("NearbyMap"),
    [navigation],
  );
  const openFavorites = useCallback(() => {
    if (
      requireLogin(
        () => navigation.navigate("Login"),
        "xem địa điểm yêu thích",
        () => useSession.getState().setTab("favorites"),
      )
    ) {
      useSession.getState().setTab("favorites");
    }
  }, [navigation]);
  const openOffline = useCallback(
    () => navigation.navigate("Settings"),
    [navigation],
  );
  const openHistory = useCallback(() => {
    if (
      requireLogin(
        () => navigation.navigate("Login"),
        "xem lịch sử hoạt động",
        () => navigation.navigate("History"),
      )
    ) {
      navigation.navigate("History");
    }
  }, [navigation]);
  const signIn = useCallback(() => {
    clearPendingAuthAction();
    navigation.navigate("Login");
  }, [navigation]);

  return (
    <CityOverviewView
      active={activeHome && focusedScreen}
      onOpenNearby={openNearby}
      onOpenFavorites={openFavorites}
      onOpenOffline={openOffline}
      onOpenHistory={openHistory}
      onSignIn={signIn}
      stats={{
        total: statsQuery.data?.total_toilets ?? null,
        loading: statsLoading,
        error: statsError,
        updatedAt: statsUpdatedAt,
        onRetry: () => void statsQuery.refetch(),
      }}
      nearby={{
        count: nearbyCount,
        loading: nearbyLoading,
        error: nearbyError,
        offline,
        radiusMeters,
        updatedAt: nearbyUpdatedAt,
      }}
      favorites={{
        names: favoriteNames,
        count: favoriteItems.length,
        loaded: favoriteLoaded,
      }}
      history={{
        items: historyItems,
        loaded: historyLoaded,
      }}
      journey={{
        signedIn,
        loading: journeyLoading,
        error: journeyError,
        gamification: signedIn ? (meStats?.gamification ?? null) : null,
        contributions: signedIn ? journeyContributions : null,
        onRetry: () => void meStatsQuery.refetch(),
      }}
      offline={{
        savedCount,
        hydrated: offlineHydrated,
        downloading,
        downloadProgress,
        lastDownloadCount: lastDownload?.count ?? null,
      }}
      locationLabel={locationLabel}
      online={online}
      width={windowW}
      topInset={insets.top}
      insetLeft={insets.left}
      insetRight={insets.right}
      navClear={navClear}
    />
  );
}
