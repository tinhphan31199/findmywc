import { memo, useCallback, useMemo, useRef } from "react";
import {
  CircleLayer,
  Images,
  ShapeSource,
  SymbolLayer,
  type CircleLayerStyle,
  type Expression,
  type OnPressEvent,
  type ShapeSourceRef,
  type SymbolLayerStyle,
} from "@maplibre/maplibre-react-native";
import type { Feature, Point } from "geojson";
import type { NearbyToilet } from "../../types";
import { colors } from "../../theme";
import { buildToiletFeatures } from "./homeMapData";

const images = {
  "flushy-toilet": require("../../assets/map/toilet.png"),
  "flushy-store": require("../../assets/map/store.png"),
  "flushy-cart": require("../../assets/map/cart.png"),
  "flushy-mall": require("../../assets/map/mall.png"),
  "flushy-dept": require("../../assets/map/dept.png"),
  "flushy-gas": require("../../assets/map/gas.png"),
  "flushy-private": require("../../assets/map/private.png"),
  "flushy-roof-0": require("../../assets/map/roof-0.png"),
  "flushy-roof-1": require("../../assets/map/roof-1.png"),
  "flushy-roof-2": require("../../assets/map/roof-2.png"),
  "flushy-roof-3": require("../../assets/map/roof-3.png"),
  "flushy-roof-4": require("../../assets/map/roof-4.png"),
  "flushy-badge-0": require("../../assets/map/badge-0.png"),
  "flushy-badge-1": require("../../assets/map/badge-1.png"),
  "flushy-badge-2": require("../../assets/map/badge-2.png"),
};
const MapImages = memo(function MapImages() { return <Images images={images} />; });
const singles: Expression = ["!", ["has", "point_count"]];
const clusters: Expression = ["has", "point_count"];
const hitbox = { width: 44, height: 44 };
const clusterCircle: CircleLayerStyle = {
  circleColor: colors.primaryDark,
  circleStrokeColor: colors.surface,
  circleStrokeWidth: 3,
  circleRadius: ["step", ["get", "point_count"], 22, 10, 26, 100, 30],
};
const textFont = ["Roboto Regular"];
const clusterText: SymbolLayerStyle = {
  textFont,
  textField: ["to-string", ["get", "point_count_abbreviated"]],
  textSize: 15,
  textColor: colors.surface,
  textAllowOverlap: true,
  textIgnorePlacement: true,
  textPitchAlignment: "viewport",
  textRotationAlignment: "viewport",
};

export const HomeMapLayers = memo(function HomeMapLayers({
  toilets, selectedId, focusedId, tippedId, onSelect, onCluster,
}: {
  toilets: NearbyToilet[];
  selectedId?: string;
  focusedId?: string;
  tippedId?: string;
  onSelect: (toilet: NearbyToilet) => void;
  onCluster: (longitude: number, latitude: number, zoom: number) => void;
}) {
  const sourceRef = useRef<ShapeSourceRef>(null);
  const shape = useMemo(() => buildToiletFeatures(toilets), [toilets]);
  const byId = useMemo(() => new Map(toilets.map((t) => [t.id, t])), [toilets]);
  const styles = useMemo(() => {
    const focused: Expression = ["==", ["get", "toiletId"], focusedId ?? ""];
    const picked: Expression = ["any", focused, ["==", ["get", "toiletId"], selectedId ?? ""]];
    const highlighted: Expression = ["any", picked, ["==", ["get", "toiletId"], tippedId ?? ""]];
    const size: Expression = ["interpolate", ["linear"], ["zoom"],
      15.5, ["case", focused, 1.3, picked, 1.18, 1],
      18.5, ["case", focused, 1.04, picked, 0.94, 0.8],
    ];
    const icon: SymbolLayerStyle = {
      iconImage: ["concat", "flushy-", ["get", "icon"]],
      iconSize: size,
      iconAllowOverlap: true,
      iconIgnorePlacement: true,
      iconPitchAlignment: "viewport",
      iconRotationAlignment: "viewport",
      symbolSortKey: ["case", picked, 1, 0],
    };
    const roof: SymbolLayerStyle = {
      ...icon,
      iconImage: ["case", focused, "flushy-roof-4", ["match", ["get", "statusColor"],
        colors.open, "flushy-roof-0", colors.closed, "flushy-roof-1", colors.reported, "flushy-roof-2", "flushy-roof-3"]],
      iconOffset: [0, -23],
    };
    const badge: SymbolLayerStyle = {
      textFont,
      textField: ["get", "label"],
      textSize: 12,
      textColor: ["case", picked, colors.surface, ["get", "textColor"]],
      textOffset: [0, 2.9],
      textAllowOverlap: false,
      textPitchAlignment: "viewport",
      textRotationAlignment: "viewport",
      iconImage: ["case", picked, "flushy-badge-2", ["match", ["get", "bubbleColor"], colors.chip, "flushy-badge-0", "flushy-badge-1"]],
      iconTextFit: "both",
      iconTextFitPadding: [3, 8, 3, 8],
      iconAllowOverlap: false,
      iconPitchAlignment: "viewport",
      iconRotationAlignment: "viewport",
      symbolSortKey: ["case", picked, -1, 0],
    };
    return { icon, roof, badge, highlightFilter: ["all", singles, highlighted] as Expression };
  }, [selectedId, focusedId, tippedId]);
  const onPress = useCallback(async (event: OnPressEvent) => {
    const feature = event.features[0];
    if (!feature || feature.geometry.type !== "Point") return;
    if (feature.properties?.cluster) {
      try {
        const zoom = await sourceRef.current?.getClusterExpansionZoom(feature);
        if (zoom == null) return;
        const [longitude, latitude] = feature.geometry.coordinates;
        onCluster(longitude, latitude, zoom);
      } catch {}
      return;
    }
    const toilet = byId.get(feature.properties?.toiletId);
    if (toilet) onSelect(toilet);
  }, [byId, onSelect, onCluster]);

  return (
    <>
      <MapImages />
      <ShapeSource ref={sourceRef} id="home-toilets" shape={shape} cluster clusterRadius={56}
        clusterMaxZoomLevel={14} onPress={onPress} hitbox={hitbox}>
        <CircleLayer id="home-clusters" filter={clusters} style={clusterCircle} />
        <SymbolLayer id="home-cluster-count" filter={clusters} style={clusterText} />
        <CircleLayer id="home-pin-highlight" filter={styles.highlightFilter} style={{
          circleRadius: 30, circleColor: colors.primary, circleStrokeColor: colors.surface,
          circleStrokeWidth: 2, circlePitchAlignment: "viewport",
        }} />
        <SymbolLayer id="home-pin-tiles" filter={singles} style={styles.icon} />
        <SymbolLayer id="home-pin-roofs" filter={singles} style={styles.roof} />
        <SymbolLayer id="home-pin-distances" filter={singles} style={styles.badge} />
      </ShapeSource>
    </>
  );
});

const dotHalo = { circleRadius: 26, circleColor: "rgba(25,184,176,0.22)", circlePitchAlignment: "viewport" as const };
const dotRing = { circleRadius: 15, circleColor: colors.surface, circlePitchAlignment: "viewport" as const };
const dotCore = { circleRadius: 10, circleColor: colors.primary, circleStrokeWidth: 2, circleStrokeColor: colors.surface, circlePitchAlignment: "viewport" as const };
export const HomeUserDot = memo(function HomeUserDot({ latitude, longitude }: { latitude: number; longitude: number }) {
  const shape = useMemo<Feature<Point>>(() => ({
    type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [longitude, latitude] },
  }), [latitude, longitude]);
  return (
    <ShapeSource id="home-user" shape={shape}>
      <CircleLayer id="home-user-halo" style={dotHalo} />
      <CircleLayer id="home-user-ring" style={dotRing} />
      <CircleLayer id="home-user-core" style={dotCore} />
    </ShapeSource>
  );
});
