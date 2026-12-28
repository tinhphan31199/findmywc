import { useCallback, useEffect, useState } from "react";
import {
  getCachedGoongMapStyle,
  GOONG_MAP_STYLE_URL,
  loadGoongMapStyle,
  type GoongMapStyle,
} from "../utils/goongMap";

export function useGoongMapStyle() {
  const enabled = GOONG_MAP_STYLE_URL !== null;
  const [style, setStyle] = useState<GoongMapStyle | null>(() =>
    enabled ? getCachedGoongMapStyle() : null,
  );
  const [failed, setFailed] = useState(false);
  const [requestVersion, setRequestVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    loadGoongMapStyle()
      .then((loaded) => {
        if (!active) return;
        setStyle(loaded);
        setFailed(false);
      })
      .catch(() => {
        if (!active) return;
        setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [enabled, requestVersion]);

  const retry = useCallback(() => {
    if (!enabled || getCachedGoongMapStyle()) return;
    setFailed(false);
    setRequestVersion((value) => value + 1);
  }, [enabled]);

  return { enabled, style, failed, retry };
}
