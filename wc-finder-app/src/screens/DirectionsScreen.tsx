import { ActivityIndicator, BackHandler, Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Camera, LineLayer, MapView, PointAnnotation, ShapeSource, type CameraRef, type PointAnnotationRef } from "@maplibre/maplibre-react-native";
import mobileAds, { BannerAd, BannerAdSize, TestIds } from "react-native-google-mobile-ads";
import type BottomSheet from "@gorhom/bottom-sheet";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useIsFocused } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useKeepAwake } from "expo-keep-awake";
import Svg, { Path } from "react-native-svg";
import type { RootStackParamList } from "../navigation/types";
import { useNavigationRoute } from "../hooks/useNavigationRoute";
import type { RouteMode, RouteStep } from "../services/directions";
import { fetchNearbyParking, type ParkingMode, type ParkingSuggestion } from "../services/parking";
import { toiletApi } from "../services/toilets";
import { useMapStore } from "../stores/mapStore";
import { colors, fonts, outline, spacing } from "../theme";
import { ArtIcon } from "../components/ArtIcon";
import { ArtTile } from "../components/ArtTile";
import { CachedImage } from "../components/CachedImage";
import { PhotoLightbox } from "../components/PhotoLightbox";
import { ONBOARD_ART_1 } from "../assets/slideArtSource";
import { ToiletArt } from "../components/markerArt";
import { HomeUserDot } from "../components/home/HomeMapLayers";
import { GoongMapFallback } from "../components/GoongMapFallback";
import { MapLoadOverlay } from "../components/MapLoadOverlay";
import { ParkingSuggestions } from "../components/ParkingSuggestions";
import { StartPointSheet } from "../components/StartPointSheet";
import { clearNativeCameraStop, clearNativeCameraStopOnRegionChange, easeMapCamera, fitMapCamera, HOME_ZOOM, lineFeature, MAX_MAP_ZOOM, MIN_MAP_ZOOM } from "../utils/goongMap";
import { useGoongMapStyle } from "../hooks/useGoongMapStyle";
import { thumbUrl } from "../utils/image";
import { getNavigationPlaceInfo, type NavigationPlaceInfo } from "../utils/navigationPlaceInfo";
import { DASHED_ROUTE_PATTERN_PX, dashArrayForWidth, routeWidth } from "../utils/navigationStyle";
import { describeFollowingManeuver, describeManeuver } from "../utils/navigationProgress";
import { distanceMeters } from "../utils/distance";
import { displayPlaceName, formatDistance, formatWalking } from "../utils/format";
import { noti } from "../utils/noti";
import { openLocationSettings } from "../utils/permissions";

type Props = NativeStackScreenProps<RootStackParamList, "Directions">;
const ROUTE_BLUE = "#2675EF";
const AD_BANNER_UNIT = (process.env.EXPO_PUBLIC_ADMOB_BANNER_UNIT ?? "").trim() || (__DEV__ ? TestIds.BANNER : "");
const MODES: { key: RouteMode; label: string }[] = [
  { key: "foot", label: "Đi bộ" }, { key: "motorbike", label: "Xe máy" }, { key: "car", label: "Ô tô" },
];
let adsInitialization: Promise<unknown> | null = null;

function NavigationAwake() {
  useKeepAwake("flushy-navigation");
  return null;
}

function ManeuverIcon({ step, size = 48, color = colors.surface }: { step: RouteStep | null; size?: number; color?: string }) {
  const maneuver = step?.maneuver;
  const left = maneuver?.modifier?.includes("left");
  const turn = maneuver?.modifier && maneuver.modifier !== "straight";
  let path = "M24 42V8M13 19L24 8l11 11";
  if (maneuver?.type === "arrive") path = "M12 42V8h25l-5 8 5 8H12";
  else if (maneuver?.type.includes("roundabout") || maneuver?.type.includes("rotary")) path = "M24 43V33a11 11 0 1 1 11-11v-8M29 20l6-6 6 6";
  else if (maneuver?.modifier === "uturn") path = "M34 41V17a10 10 0 0 0-20 0v12M6 21l8 8 8-8";
  else if (turn) path = "M14 42V25a10 10 0 0 1 10-10h16M30 5l10 10-10 10";
  return <Svg width={size} height={size} viewBox="0 0 48 48" accessible={false}>
    <Path d={path} transform={left ? "translate(48,0) scale(-1,1)" : undefined} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

function ModeIcon({ mode, color }: { mode: RouteMode; color: string }) {
  const path = mode === "car" ? "M4 17V11l3-6h10l3 6v6M4 11h16M6 17v3m12-3v3M7 14h1m8 0h1" :
    mode === "motorbike" ? "M7 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0m16 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0M7 17l2-6h4l2 6M13 11l2-5h3l2 11M15 6h4" :
      "M14 3a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M12 7l-2 7 4 4 1 5m-5-9-3 8M12 7l4 6 4 1M12 7l-5 3-2 4";
  return <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
    <Path d={path} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

const PlaceInfoCard = memo(function PlaceInfoCard({ info, onOpenPhoto }: {
  info: NavigationPlaceInfo;
  onOpenPhoto: (urls: string[], index: number) => void;
}) {
  return <View style={styles.placeInfo}>
    {info.photos.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoStrip} accessibilityLabel={`Ảnh địa điểm, ${info.photos.length} ảnh`}>
      {info.photos.map((url, index) => <TouchableOpacity key={url} activeOpacity={0.85} onPress={() => onOpenPhoto(info.photos, index)} accessibilityRole="imagebutton" accessibilityLabel={`Mở ảnh ${index + 1} trên ${info.photos.length}`}>
        <View style={styles.photoFrame}>
          <CachedImage source={{ uri: thumbUrl(url) }} style={styles.photoThumb} />
          <View style={styles.photoCountBadge}><Text style={styles.photoCountText}>{index + 1}/{info.photos.length}</Text></View>
        </View>
      </TouchableOpacity>)}
    </ScrollView>}
    <View style={styles.addressRow}>
      <ArtIcon name="pin" size={14} />
      <Text style={styles.addressText} numberOfLines={2}>{info.address ?? "Chưa cập nhật địa chỉ"}</Text>
    </View>
    <View style={styles.factsWrap}>
      <View style={[styles.factPill, styles.factRating]}><ArtIcon name="star" size={13} /><Text style={styles.factText}>{info.ratingText}</Text></View>
      <View style={[styles.factPill, info.openNow === true && styles.factOpen, info.openNow === false && styles.factClosed]}>
        <ArtIcon name="clock" size={13} />
        <Text style={[styles.factText, info.openNow === true && styles.factOpenText, info.openNow === false && styles.factClosedText]}>{info.hoursText}</Text>
      </View>
      <View style={styles.factPill}><Text style={styles.factText}>{info.categoryLabel}</Text></View>
      <View style={styles.factPill}><Text style={styles.factText}>{info.feeLabel}</Text></View>
      <View style={[styles.factPill, info.hasParking === true && styles.factOpen, info.hasParking === false && styles.factClosed]}>
        <Text style={[styles.factText, info.hasParking === true && styles.factOpenText, info.hasParking === false && styles.factClosedText]}>{info.parkingLabel}</Text>
      </View>
      {info.genderLabel && <View style={styles.factPill}><Text style={styles.factText}>{info.genderLabel}</Text></View>}
      <View style={styles.factPill}><ArtIcon name="shield" size={13} /><Text style={styles.factText}>{info.verificationText}</Text></View>
    </View>
    {info.amenitiesText && <View style={styles.amenityRow}><ArtIcon name="check" size={13} /><Text style={styles.amenityText} numberOfLines={2}>Tiện ích: {info.amenitiesText}</Text></View>}
  </View>;
});

export function DirectionsScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { id } = route.params;
  const detail = useQuery({ queryKey: ["toilet", id], queryFn: () => toiletApi.detail(id), staleTime: 60_000, gcTime: 5 * 60_000 });
  const lat = detail.data?.location.latitude;
  const lng = detail.data?.location.longitude;
  const destination = useMemo(() => lat != null && lng != null ? { latitude: lat, longitude: lng } : null, [lat, lng]);
  const [mode, setMode] = useState<RouteMode>("foot");
  const parkingMode: ParkingMode | null = mode === "motorbike" || mode === "car" ? mode : null;
  const nav = useNavigationRoute(destination, mode, focused);
  const parkingQuery = useQuery({
    queryKey: ["parking", lat, lng, parkingMode],
    queryFn: async () => (destination && parkingMode ? fetchNearbyParking(destination, parkingMode) : []),
    enabled: destination != null && parkingMode != null,
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
    retry: false,
  });
  const parking = useMemo(() => (parkingMode ? parkingQuery.data ?? [] : []), [parkingMode, parkingQuery.data]);
  const manualOrigin = useMapStore((state) => state.routeStart);
  const cameraRef = useRef<CameraRef>(null);
  const arrowRef = useRef<PointAnnotationRef>(null);
  const destPinRef = useRef<PointAnnotationRef>(null);
  const startRef = useRef<BottomSheet>(null);
  const [startOpen, setStartOpen] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const [mapEpoch, setMapEpoch] = useState(0);
  const { enabled: mapConfigured, style: goongMapStyle, failed: goongStyleFailed, retry: retryGoongStyle } = useGoongMapStyle();
  const [cameraBearing, setCameraBearing] = useState(0);
  const [topHeight, setTopHeight] = useState(150);
  const [bottomHeight, setBottomHeight] = useState(220);
  const [adsReady, setAdsReady] = useState(false);
  const [lightbox, setLightbox] = useState<{ urls: string[]; index: number } | null>(null);
  const [activeInfoOpen, setActiveInfoOpen] = useState(false);
  const [selectedParkingId, setSelectedParkingId] = useState<string | null>(null);
  const placeName = displayPlaceName(detail.data?.name);
  const placeInfo = useMemo(() => (detail.data ? getNavigationPlaceInfo(detail.data) : null), [detail.data]);
  const openPhoto = useCallback((urls: string[], index: number) => setLightbox({ urls, index }), []);
  const position = nav.gpsReady ? nav.position : null;
  const heading = position?.coords.heading != null && position.coords.heading >= 0 && (position.coords.speed ?? 0) > 0.8 ? position.coords.heading : nav.progress?.heading ?? 0;
  const arrowHeading = (heading - cameraBearing + 360) % 360;
  const arrived = nav.started && nav.progress?.arrived;
  const distance = nav.started ? nav.progress?.remainingDistanceMeters : nav.route?.distanceMeters;
  const seconds = nav.started ? nav.progress?.remainingSeconds : nav.route?.durationSeconds;
  const eta = seconds != null ? new Date(Date.now() + seconds * 1000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "—";
  const canStart = nav.gpsReady && !!nav.route && !nav.route.fallback && !nav.trip.isFetching;
  const offline = !!nav.route?.fallback || nav.trip.isError;
  const gpsMessage = nav.locationState === "DISABLED" ? "GPS đang tắt" : nav.locationState === "DENIED" ? "Chưa cấp quyền vị trí" : nav.locationState === "GRANTED" && nav.position ? "Tín hiệu GPS chưa chính xác" : "Đang xác định vị trí của bạn";
  const guidance = arrived ? "Bạn đã đến nơi" : !nav.gpsReady ? gpsMessage : nav.rerouting ? "Đang tính lại đường…" : offline ? "Chưa cập nhật được đường đi" : describeManeuver(nav.progress?.nextStep ?? null);
  const followingStep = nav.progress?.followingStep ?? null;
  const followingGuidance = nav.started && nav.gpsReady && !nav.rerouting && !offline && !arrived ? describeFollowingManeuver(followingStep) : null;
  const fullLine = useMemo(() => nav.route ? lineFeature(nav.route.coords) : null, [nav.route]);
  const remainingLine = useMemo(() => nav.started && nav.progress ? lineFeature(nav.progress.remainingCoords) : fullLine, [nav.started, nav.progress, fullLine]);
  const traveledLine = useMemo(() => nav.started && nav.progress ? lineFeature(nav.progress.traveledCoords) : null, [nav.started, nav.progress]);
  const cameraDefaults = useMemo(() => destination ? { centerCoordinate: [destination.longitude, destination.latitude], zoomLevel: HOME_ZOOM } : undefined, [destination]);
  const routeDash = nav.route?.fallback || mode === "foot" ? DASHED_ROUTE_PATTERN_PX : null;
  const travelDash = mode === "foot" ? DASHED_ROUTE_PATTERN_PX : null;
  const outlineDash = dashArrayForWidth(11, routeDash);
  const routeLineDash = dashArrayForWidth(7, routeDash);
  const traveledDash = dashArrayForWidth(6, travelDash);

  useEffect(() => {
    if (nav.started) setActiveInfoOpen(false);
  }, [nav.started]);
  useEffect(() => {
    setSelectedParkingId(null);
  }, [lat, lng, mode]);
  useEffect(() => {
    if (selectedParkingId && !parking.some((spot) => spot.id === selectedParkingId)) setSelectedParkingId(null);
  }, [parking, selectedParkingId]);
  useEffect(() => {
    if (!AD_BANNER_UNIT) return;
    let mounted = true;
    adsInitialization ??= mobileAds().initialize().catch(() => { adsInitialization = null; return null; });
    void adsInitialization.then((result) => { if (mounted && result) setAdsReady(true); });
    return () => { mounted = false; };
  }, []);
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (startOpen) { startRef.current?.close(); return true; }
      if (nav.started) { nav.stop(); return true; }
      return false;
    });
    return () => subscription.remove();
  }, [startOpen, nav.started, nav.stop]);
  useEffect(() => {
    if (!mapReady || nav.started || !nav.route) return;
    fitMapCamera(cameraRef.current, nav.route.coords, [insets.top + topHeight + 24, 40, bottomHeight + 24, 40], 500);
  }, [mapReady, nav.started, nav.route, insets.top, topHeight, bottomHeight]);
  useEffect(() => {
    if (!mapReady || !nav.started || !nav.following || !position) return;
    easeMapCamera(cameraRef.current, {
      centerCoordinate: [position.coords.longitude, position.coords.latitude],
      zoomLevel: mode === "foot" ? 17.5 : 17,
      heading,
      pitch: mode === "foot" ? 30 : 45,
      padding: { paddingTop: insets.top + topHeight + 24, paddingRight: 24, paddingBottom: bottomHeight + 24, paddingLeft: 24 },
      animationDuration: 600,
    });
  }, [mapReady, nav.started, nav.following, position?.coords.latitude, position?.coords.longitude, heading, mode, insets.top, topHeight, bottomHeight]);
  useEffect(() => { arrowRef.current?.refresh(); }, [arrowHeading, mapReady]);

  const overview = () => {
    nav.setFollowing(false);
    easeMapCamera(cameraRef.current, { heading: 0, pitch: 0, animationDuration: 300 });
    if (nav.route) fitMapCamera(cameraRef.current, nav.route.coords, [insets.top + topHeight + 24, 40, bottomHeight + 24, 40], 500);
  };
  const recenter = () => {
    if (nav.started) { nav.setFollowing(true); return; }
    if (position) easeMapCamera(cameraRef.current, { centerCoordinate: [position.coords.longitude, position.coords.latitude], zoomLevel: 16, heading: 0, pitch: 0, animationDuration: 500 });
    else nav.requestLocationAccess();
  };
  const openLocationPermissionSettings = () => {
    if (nav.locationState === "DISABLED") openLocationSettings();
    else void Linking.openSettings().catch(() => {});
  };
  const openExternalMaps = async () => {
    if (lat == null || lng == null || offline || nav.route?.fallback) return;
    const gMode = mode === "foot" ? "walking" : "driving";
    const start = manualOrigin
      ?? (position ? { latitude: position.coords.latitude, longitude: position.coords.longitude } : nav.route?.coords[0] ?? null);
    const destPair = `${lat},${lng}`;
    const startPair = start ? `${start.latitude},${start.longitude}` : null;
    const originParam = startPair ? `&origin=${startPair}` : "";
    const googleWeb = `https://www.google.com/maps/dir/?api=1${originParam}&destination=${destPair}&travelmode=${gMode}`;
    try {
      if (Platform.OS === "ios") {
        const saddr = startPair ? `saddr=${startPair}&` : "";
        const googleApp = `comgooglemaps://?${saddr}daddr=${destPair}&directionsmode=${gMode}`;
        if (await Linking.canOpenURL(googleApp)) { await Linking.openURL(googleApp); return; }
        const appleFlag = mode === "foot" ? "w" : "d";
        await Linking.openURL(`http://maps.apple.com/?${saddr}daddr=${destPair}&dirflg=${appleFlag}`);
        return;
      }
      const nativeNav = startPair
        ? `https://www.google.com/maps/dir/?api=1&origin=${startPair}&destination=${destPair}&travelmode=${gMode}`
        : `google.navigation:q=${destPair}&mode=${mode === "foot" ? "w" : "d"}`;
      if (await Linking.canOpenURL(nativeNav)) { await Linking.openURL(nativeNav); return; }
      const geo = startPair ? `geo:${startPair}?q=${destPair}` : `geo:0,0?q=${destPair}`;
      if (await Linking.canOpenURL(geo)) { await Linking.openURL(geo); return; }
      await Linking.openURL(googleWeb);
    } catch { noti("Không mở được bản đồ", "Không tìm thấy ứng dụng bản đồ trên thiết bị."); }
  };
  const selectParking = (spot: ParkingSuggestion) => {
    setSelectedParkingId(spot.id);
    if (!mapReady || !destination) return;
    const paddingTop = insets.top + topHeight + 24;
    const paddingBottom = bottomHeight + 24;
    if (distanceMeters(destination, spot) < 80) {
      easeMapCamera(cameraRef.current, {
        centerCoordinate: [spot.longitude, spot.latitude],
        zoomLevel: 17.5,
        heading: 0,
        pitch: 0,
        padding: { paddingTop, paddingRight: 32, paddingBottom, paddingLeft: 32 },
        animationDuration: 500,
      });
      return;
    }
    fitMapCamera(cameraRef.current, [destination, spot], [paddingTop, 48, paddingBottom, 48], 500);
  };

  return <View style={styles.root}>
    {nav.started && focused && <NavigationAwake />}
    {detail.isLoading || detail.isError || !destination ? <View style={styles.stateBox}>
      <ArtTile source={ONBOARD_ART_1.source} size={80} radius={28} />
      {detail.isLoading ? <ActivityIndicator color={colors.primary} /> : null}
      <Text style={styles.stateTitle}>{detail.isLoading ? "Đang tải địa điểm…" : detail.isError ? "Không tải được địa điểm" : "Địa điểm chưa có tọa độ"}</Text>
      {!detail.isLoading && <>
        <Text style={styles.stateDescription}>{detail.isError ? "Kiểm tra kết nối mạng rồi thử lại." : "Chưa thể tìm đường đến địa điểm này."}</Text>
        {detail.isError && <TouchableOpacity style={styles.primaryButton} onPress={() => detail.refetch()}><Text style={styles.primaryText}>Thử lại</Text></TouchableOpacity>}
        <TouchableOpacity style={styles.textButton} onPress={() => navigation.goBack()}><Text style={styles.linkText}>Quay lại</Text></TouchableOpacity>
      </>}
    </View> : mapConfigured ? (goongMapStyle ? <MapView
      key={`directions-map-${mapEpoch}`} style={styles.map} mapStyle={goongMapStyle}
      regionDidChangeDebounceTime={0} zoomEnabled scrollEnabled pitchEnabled rotateEnabled
      attributionEnabled logoEnabled={false} compassEnabled={false}
      onDidFinishLoadingMap={() => { setMapReady(true); setMapFailed(false); }}
      onDidFailLoadingMap={() => setMapFailed(true)}
      onRegionWillChange={(event) => {
        if (!event.properties?.isUserInteraction) return;
        nav.setFollowing(false);
        clearNativeCameraStop(cameraRef.current);
      }}
      onRegionDidChange={(event) => {
        clearNativeCameraStopOnRegionChange(cameraRef.current, !!event.properties?.isUserInteraction);
        const bearing = event.properties?.heading ?? 0;
        setCameraBearing((previous) => Math.abs(previous - bearing) > 2 ? bearing : previous);
      }}
    >
      <Camera ref={cameraRef} defaultSettings={cameraDefaults} minZoomLevel={MIN_MAP_ZOOM} maxZoomLevel={MAX_MAP_ZOOM} />
      {traveledLine && <ShapeSource id="directions-traveled" shape={traveledLine}><LineLayer id="directions-traveled-line" style={{ lineColor: "#98A6B8", lineWidth: routeWidth(6), lineCap: "round", lineJoin: "round", ...(traveledDash ? { lineDasharray: traveledDash } : {}) }} /></ShapeSource>}
      {remainingLine && <ShapeSource id="directions-route" shape={remainingLine}>
        <LineLayer id="directions-route-outline" style={{ lineColor: outline.white95, lineWidth: routeWidth(11), lineCap: "round", lineJoin: "round", ...(outlineDash ? { lineDasharray: outlineDash } : {}) }} />
        <LineLayer id="directions-route-line" style={{ lineColor: offline ? colors.body : ROUTE_BLUE, lineWidth: routeWidth(7), lineCap: "round", lineJoin: "round", ...(routeLineDash ? { lineDasharray: routeLineDash } : {}) }} />
      </ShapeSource>}
      {parkingMode && mapReady && parking.map((spot, index) => {
        const selected = selectedParkingId === spot.id;
        return <PointAnnotation key={`parking-${spot.id}`} id={`directions-parking-${index}`} coordinate={[spot.longitude, spot.latitude]} anchor={{ x: 0.5, y: 0.5 }} onSelected={() => selectParking(spot)}>
          <View collapsable={false} style={[styles.parkingMarker, selected && styles.parkingMarkerSelected]}>
            <Text style={[styles.parkingMarkerText, selected && styles.parkingMarkerTextSelected]} allowFontScaling={false}>P</Text>
          </View>
        </PointAnnotation>;
      })}
      {mapReady && position && (nav.started ? <PointAnnotation ref={arrowRef} id="navigation-user" coordinate={[position.coords.longitude, position.coords.latitude]} anchor={{ x: 0.5, y: 0.5 }}>
        <View collapsable={false} style={styles.arrowWrap} onLayout={() => arrowRef.current?.refresh()}>
          <Svg width={52} height={52} viewBox="0 0 52 52" accessible={false}>
            <Path d="M26 5L43 43 26 35 9 43Z" transform={`rotate(${arrowHeading},26,26)`} fill={ROUTE_BLUE} stroke={colors.surface} strokeWidth={3} strokeLinejoin="round" />
          </Svg>
        </View>
      </PointAnnotation> : <HomeUserDot latitude={position.coords.latitude} longitude={position.coords.longitude} />)}
      {mapReady && !position && manualOrigin && <HomeUserDot latitude={manualOrigin.latitude} longitude={manualOrigin.longitude} />}
      {mapReady && <PointAnnotation ref={destPinRef} id="directions-dest" coordinate={[destination.longitude, destination.latitude]} anchor={{ x: 0.5, y: 1 }}>
        <View collapsable={false} style={styles.destinationMarker}>
          <View style={styles.destinationPin}><ToiletArt size={28} onLoad={() => destPinRef.current?.refresh()} /></View>
          <View style={styles.pinTail} />
        </View>
      </PointAnnotation>}
    </MapView> : <View style={[styles.map, styles.mapPlaceholder]} />) : <GoongMapFallback style={styles.map} />}
    {(mapFailed || goongStyleFailed) && mapConfigured && <MapLoadOverlay onRetry={() => { setMapReady(false); setMapFailed(false); setMapEpoch((value) => value + 1); retryGoongStyle(); }} />}

    <View style={[styles.topOverlay, { top: insets.top + 12, left: insets.left + 16, right: insets.right + 16 }]} onLayout={(event) => setTopHeight(event.nativeEvent.layout.height)}>
      {nav.started ? <View style={[styles.guidance, (!nav.gpsReady || offline) && styles.guidanceWarning]} accessibilityLiveRegion="polite">
        <ManeuverIcon step={arrived ? { name: "", distanceMeters: 0, durationSeconds: 0, maneuver: { type: "arrive", location: destination! } } : nav.gpsReady && !nav.rerouting && !offline ? nav.progress?.nextStep ?? null : null} size={56} />
        <View style={styles.guidanceContent}>
          {nav.gpsReady && !nav.rerouting && !offline && !arrived && <Text style={styles.turnDistance}>{formatDistance(nav.progress?.distanceToManeuver ?? 0)}</Text>}
          <Text style={styles.guidanceTitle}>{guidance}</Text>
          <Text style={styles.guidanceRoad} numberOfLines={2}>{arrived ? placeName : nav.progress?.nextStep?.name || placeName}</Text>
          {followingGuidance && <View style={styles.guidanceNextRow}>
            <ManeuverIcon step={followingStep} size={18} color="#DBF2EB" />
            <Text style={styles.guidanceNextText} numberOfLines={1}>{followingGuidance}</Text>
          </View>}
          {(!nav.gpsReady || offline) && <TouchableOpacity style={styles.guidanceAction} onPress={!nav.gpsReady ? nav.requestLocationAccess : nav.retry}><Text style={styles.guidanceActionText}>{!nav.gpsReady ? "Kiểm tra vị trí" : "Thử lại"}</Text></TouchableOpacity>}
        </View>
      </View> : <View style={styles.previewHeader}>
        <TouchableOpacity style={styles.iconButton} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Quay lại"><ArtIcon name="back" size={24} /></TouchableOpacity>
        <View style={styles.previewHeading}><Text style={styles.eyebrow}>ĐƯỜNG ĐẾN WC</Text><Text style={styles.previewDestination} numberOfLines={2}>{placeName || "Điểm đến"}</Text></View>
      </View>}
      {!nav.started && destination && <View style={styles.modeBar}>{MODES.map((item) => <TouchableOpacity key={item.key} onPress={() => setMode(item.key)} style={[styles.modeChip, item.key === mode && styles.modeChipSelected]} accessibilityRole="button" accessibilityLabel={`Phương tiện ${item.label}`} accessibilityState={{ selected: item.key === mode }}>
        <ModeIcon mode={item.key} color={item.key === mode ? colors.surface : colors.body} />
        <Text style={[styles.modeLabel, item.key === mode && styles.modeLabelSelected]}>{item.label}</Text>
      </TouchableOpacity>)}</View>}
    </View>

    {destination && <View style={[styles.mapControls, { right: insets.right + 16, bottom: bottomHeight + 24 }]}>
      <TouchableOpacity style={styles.controlButton} onPress={overview} accessibilityRole="button" accessibilityLabel="Xem toàn bộ lộ trình"><ArtIcon name="compass" size={25} /></TouchableOpacity>
      <TouchableOpacity style={[styles.controlButton, nav.following && styles.controlActive]} onPress={recenter} accessibilityRole="button" accessibilityLabel="Về vị trí và tiếp tục điều hướng"><ArtIcon name="locate" size={25} /></TouchableOpacity>
    </View>}
    {nav.started && !nav.following && <TouchableOpacity style={[styles.followButton, { bottom: bottomHeight + 24, left: insets.left + 16 }]} onPress={() => nav.setFollowing(true)} accessibilityRole="button"><ArtIcon name="locate" size={20} /><Text style={styles.followText}>Về vị trí</Text></TouchableOpacity>}

    {destination && <View style={[styles.summary, { paddingBottom: Math.max(insets.bottom, 12), paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]} onLayout={(event) => setBottomHeight(event.nativeEvent.layout.height)}>
      <View style={styles.sheetHandle} />
      {!nav.started && !nav.gpsReady && <View style={styles.locationNotice}>
        <ArtIcon name="locate" size={22} />
        <Text style={styles.noticeText}>{gpsMessage}. Cần vị trí chính xác để bắt đầu.</Text>
        {nav.permanentlyDenied ? (
          <TouchableOpacity style={styles.textButton} onPress={openLocationPermissionSettings} accessibilityRole="button" accessibilityLabel="Mở Cài đặt vị trí"><Text style={styles.linkText}>Mở Cài đặt</Text></TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.textButton} onPress={nav.requestLocationAccess} accessibilityRole="button" accessibilityLabel="Bật GPS"><Text style={styles.linkText}>Bật GPS</Text></TouchableOpacity>
        )}
      </View>}
      <View style={styles.summaryRow}>
        {nav.started && <TouchableOpacity style={styles.endButton} onPress={nav.stop} accessibilityRole="button" accessibilityLabel="Kết thúc điều hướng"><ArtIcon name="close" size={21} /></TouchableOpacity>}
        <View style={styles.tripMetrics} accessibilityLiveRegion="polite">
          <Text style={[styles.duration, arrived && styles.arrived]}>{arrived ? "Đã đến nơi" : seconds != null ? formatWalking(seconds / 60) : nav.trip.isFetching ? "Đang tính…" : "—"}</Text>
          <Text style={styles.distanceText}>{distance != null && !nav.route?.fallback ? `${formatDistance(distance)} · ${eta}` : nav.route?.fallback ? "Ngoại tuyến · đường chim bay" : "Đang tìm đường"}</Text>
        </View>
        {nav.started && placeInfo && <TouchableOpacity style={[styles.activeInfoButton, activeInfoOpen && styles.controlActive]} onPress={() => setActiveInfoOpen((value) => !value)} accessibilityRole="button" accessibilityState={{ expanded: activeInfoOpen }} accessibilityLabel={activeInfoOpen ? "Ẩn ảnh và thông tin địa điểm" : "Xem ảnh và thông tin địa điểm"}><ArtIcon name="gallery" size={20} /></TouchableOpacity>}
        {!nav.started && <TouchableOpacity style={[styles.startButton, !canStart && styles.buttonDisabled]} disabled={!canStart} onPress={nav.start} accessibilityRole="button" accessibilityState={{ disabled: !canStart }}><ManeuverIcon step={null} size={20} /><Text style={styles.primaryText}>Bắt đầu</Text></TouchableOpacity>}
      </View>
      {!nav.started && parkingMode && <ParkingSuggestions items={parking} mode={parkingMode} loading={parkingQuery.isFetching} error={parkingQuery.isError} offline={offline} selectedId={selectedParkingId} onSelect={selectParking} onRetry={() => parkingQuery.refetch()} />}
      {!nav.started && <View style={styles.previewActions}>
        {placeInfo && <TouchableOpacity style={styles.activeInfoToggle} onPress={() => setActiveInfoOpen((value) => !value)} accessibilityRole="button" accessibilityState={{ expanded: activeInfoOpen }} accessibilityLabel={activeInfoOpen ? "Ẩn ảnh và thông tin địa điểm" : "Xem ảnh và thông tin địa điểm"}>
          <ArtIcon name="gallery" size={16} />
          <Text style={styles.activeInfoToggleText}>{activeInfoOpen ? "Thu gọn" : "Ảnh & thông tin"}</Text>
          <ArtIcon name={activeInfoOpen ? "minus" : "plus"} size={14} />
        </TouchableOpacity>}
        {(!nav.position || offline) && <TouchableOpacity style={styles.textButton} onPress={() => startRef.current?.snapToIndex(0)} accessibilityRole="button" accessibilityLabel={manualOrigin ? "Đổi điểm đi" : "Nhập điểm đi"}><ArtIcon name="pin" size={17} /><Text style={styles.linkText}>{manualOrigin ? "Đổi điểm đi" : "Nhập điểm đi"}</Text></TouchableOpacity>}
        {(offline || nav.route?.fallback) && <TouchableOpacity style={styles.textButton} onPress={nav.retry} accessibilityRole="button" accessibilityLabel="Thử lại lộ trình"><Text style={styles.linkText}>Thử lại lộ trình</Text></TouchableOpacity>}
        {!offline && !nav.route?.fallback && (
          <TouchableOpacity style={styles.textButton} onPress={openExternalMaps} accessibilityRole="button" accessibilityLabel="Mở chỉ đường bằng Google Maps"><Text style={styles.secondaryLink}>Mở Google Maps</Text></TouchableOpacity>
        )}
      </View>}
      {placeInfo && activeInfoOpen && <PlaceInfoCard info={placeInfo} onOpenPhoto={openPhoto} />}
      {AD_BANNER_UNIT && adsReady && <BannerAd unitId={AD_BANNER_UNIT} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} />}
    </View>}
    <StartPointSheet ref={startRef} onDone={() => startRef.current?.close()} onOpenChange={setStartOpen} />
    <PhotoLightbox visible={lightbox != null} urls={lightbox?.urls ?? []} index={lightbox?.index ?? 0} onClose={() => setLightbox(null)} />
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.mapBg },
  map: { flex: 1 },
  mapPlaceholder: { backgroundColor: colors.mapBg },
  topOverlay: { position: "absolute", gap: 10 },
  previewHeader: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, backgroundColor: colors.surface, borderRadius: 24, elevation: 5, shadowColor: colors.ink, shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  iconButton: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  previewHeading: { flex: 1, minWidth: 0, paddingRight: 8, gap: 3 },
  eyebrow: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, color: colors.primaryDark },
  previewDestination: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 23, color: colors.ink },
  modeBar: { flexDirection: "row", alignSelf: "center", backgroundColor: colors.surface, padding: 5, borderRadius: 28, elevation: 4 },
  modeChip: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 48, paddingHorizontal: 12, borderRadius: 24 },
  modeChipSelected: { backgroundColor: colors.primaryDark },
  modeLabel: { fontFamily: fonts.semiBold, color: colors.body, fontSize: 13 },
  modeLabelSelected: { color: colors.surface },
  guidance: { flexDirection: "row", gap: 16, padding: 20, backgroundColor: colors.primaryDark, borderRadius: 24, elevation: 6, alignItems: "center" },
  guidanceWarning: { backgroundColor: "#66502E" },
  guidanceContent: { flex: 1, minWidth: 0, gap: 3 },
  turnDistance: { fontFamily: fonts.extraBold, fontSize: 34, lineHeight: 40, color: colors.surface },
  guidanceTitle: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 27, color: colors.surface },
  guidanceRoad: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: "#DBF2EB" },
  guidanceNextRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2, paddingTop: 4, borderTopWidth: 1, borderTopColor: "rgba(219,242,235,0.25)" },
  guidanceNextText: { flex: 1, minWidth: 0, fontFamily: fonts.semiBold, fontSize: 13, lineHeight: 18, color: "#DBF2EB" },
  guidanceAction: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  guidanceActionText: { fontFamily: fonts.bold, fontSize: 14, color: colors.surface, textDecorationLine: "underline" },
  mapControls: { position: "absolute", gap: 12 },
  controlButton: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", elevation: 4, borderWidth: 1, borderColor: colors.line },
  controlActive: { backgroundColor: colors.accentSoft, borderColor: colors.primary },
  followButton: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, backgroundColor: colors.surface, borderRadius: 24, paddingHorizontal: 16, elevation: 4 },
  followText: { fontFamily: fonts.bold, color: colors.primaryDark, fontSize: 14 },
  arrowWrap: { width: 60, height: 60, alignItems: "center", justifyContent: "center" },
  destinationMarker: { alignItems: "center", padding: 5 },
  destinationPin: { width: 48, height: 48, borderRadius: 18, backgroundColor: colors.accentSoft, borderWidth: 3, borderColor: colors.surface, alignItems: "center", justifyContent: "center" },
  pinTail: { width: 10, height: 10, backgroundColor: colors.primaryDark, transform: [{ rotate: "45deg" }], marginTop: -5 },
  parkingMarker: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.primaryDark, elevation: 4, shadowColor: colors.ink, shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  parkingMarkerSelected: { backgroundColor: colors.primaryDark, borderColor: colors.surface, transform: [{ scale: 1.12 }] },
  parkingMarkerText: { fontFamily: fonts.extraBold, fontSize: 14, lineHeight: 18, color: colors.primaryDark, includeFontPadding: false, textAlignVertical: "center" },
  parkingMarkerTextSelected: { color: colors.surface },
  summary: { position: "absolute", bottom: 0, left: 0, right: 0, paddingTop: 8, gap: 8, backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, elevation: 10, shadowColor: colors.ink, shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: -4 } },
  sheetHandle: { width: 32, height: 4, borderRadius: 2, alignSelf: "center", backgroundColor: colors.line, marginBottom: 2 },
  placeInfo: { gap: 6 },
  activeInfoButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceTint, borderWidth: 1, borderColor: colors.line },
  activeInfoToggle: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 10, borderRadius: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surfaceTint },
  activeInfoToggleText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primaryDark },
  photoStrip: { gap: 6, paddingRight: 4 },
  photoFrame: { width: 96, height: 64 },
  photoThumb: { width: 96, height: 64, borderRadius: 14, backgroundColor: colors.line },
  photoCountBadge: { position: "absolute", right: 5, bottom: 5, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: colors.primaryDeep },
  photoCountText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 15, color: colors.surface, includeFontPadding: false, textAlignVertical: "center" },
  addressRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  addressText: { flex: 1, minWidth: 0, fontFamily: fonts.medium, fontSize: 12, lineHeight: 17, color: colors.ink },
  factsWrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5 },
  factPill: { flexDirection: "row", alignItems: "center", gap: 4, maxWidth: "100%", minHeight: 26, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surfaceTint },
  factRating: { backgroundColor: colors.amberBg, borderColor: colors.amberLine },
  factOpen: { backgroundColor: colors.mintBg, borderColor: colors.mint },
  factClosed: { backgroundColor: colors.roseBg, borderColor: outline.danger40 },
  factText: { flexShrink: 1, fontFamily: fonts.semiBold, fontSize: 11, lineHeight: 15, color: colors.body, includeFontPadding: false, textAlignVertical: "center" },
  factOpenText: { color: colors.okDark },
  factClosedText: { color: colors.errorText },
  amenityRow: { flexDirection: "row", alignItems: "flex-start", gap: 5 },
  amenityText: { flex: 1, minWidth: 0, fontFamily: fonts.medium, fontSize: 11, lineHeight: 16, color: colors.body },
  summaryRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  tripMetrics: { flex: 1, minWidth: 0, gap: 0 },
  duration: { fontFamily: fonts.extraBold, fontSize: 24, lineHeight: 29, color: colors.primaryDark },
  arrived: { fontSize: 21 },
  distanceText: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.body },
  startButton: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 24, backgroundColor: colors.primaryDark, paddingHorizontal: 18 },
  buttonDisabled: { backgroundColor: "#A1ADAF" },
  primaryText: { fontFamily: fonts.bold, fontSize: 14, color: colors.surface },
  endButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#FDE9E7", alignItems: "center", justifyContent: "center" },
  previewActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 4 },
  textButton: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 2 },
  linkText: { fontFamily: fonts.bold, color: colors.primaryDark, fontSize: 12 },
  secondaryLink: { fontFamily: fonts.medium, color: colors.body, fontSize: 12 },
  locationNotice: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 14, backgroundColor: colors.amberBg },
  noticeText: { flex: 1, minWidth: 0, fontFamily: fonts.medium, fontSize: 12, lineHeight: 17, color: colors.ink },
  stateBox: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 28 },
  stateTitle: { fontFamily: fonts.bold, color: colors.ink, fontSize: 20, textAlign: "center" },
  stateDescription: { fontFamily: fonts.regular, color: colors.body, fontSize: 14, textAlign: "center" },
  primaryButton: { minHeight: 48, borderRadius: 24, backgroundColor: colors.primaryDark, paddingHorizontal: 28, alignItems: "center", justifyContent: "center" },
});
