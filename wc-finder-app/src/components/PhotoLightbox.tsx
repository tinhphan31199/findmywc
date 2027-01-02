import { useEffect, useRef, useState } from "react";
import {
  Modal,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CachedImage } from "./CachedImage";
import { Chevron, XMark } from "./icons";
import { colors, fonts, spacing } from "../theme";

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

// Lightbox xem ảnh full-res: pinch 2 ngón + chạm 2 lần để zoom,
// kéo 1 ngón để di khi đã zoom, nút Chevron chuyển ảnh, ✕ đóng.
// Tự viết bằng PanResponder để chạy giống nhau iOS/Android
// (ScrollView zoom chỉ có trên iOS).
export function PhotoLightbox({
  visible,
  urls,
  index,
  onClose,
}: {
  visible: boolean;
  urls: string[];
  index: number;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(index);
  const [scale, setScale] = useState(MIN_SCALE);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const g = useRef({
    scale: MIN_SCALE,
    pan: { x: 0, y: 0 },
    panStart: { x: 0, y: 0 },
    pinch: 0,
    lastTap: 0,
    moved: false,
  });

  // Mở mới / đổi ảnh: reset zoom + pan.
  useEffect(() => {
    if (!visible) return;
    setPage(clamp(index, 0, Math.max(urls.length - 1, 0)));
    setScale(MIN_SCALE);
    setPan({ x: 0, y: 0 });
    g.current = {
      scale: MIN_SCALE,
      pan: { x: 0, y: 0 },
      panStart: { x: 0, y: 0 },
      pinch: 0,
      lastTap: 0,
      moved: false,
    };
  }, [visible, index, urls.length]);

  const maxPan = (s: number) => ({
    x: Math.max((width * s - width) / 2, 0),
    // Dọc cho dư thêm để ảnh cao vẫn kéo được.
    y: 220 * s,
  });

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        const t = e.nativeEvent.touches;
        g.current.moved = false;
        if (t.length === 2) {
          const dx = t[0].pageX - t[1].pageX;
          const dy = t[0].pageY - t[1].pageY;
          g.current.pinch = Math.hypot(dx, dy);
        } else {
          g.current.panStart = { ...g.current.pan };
        }
      },
      onPanResponderMove: (e, gs) => {
        const t = e.nativeEvent.touches;
        if (Math.abs(gs.dx) + Math.abs(gs.dy) > 6) g.current.moved = true;
        if (t.length === 2 && g.current.pinch > 0) {
          const dx = t[0].pageX - t[1].pageX;
          const dy = t[0].pageY - t[1].pageY;
          const d = Math.hypot(dx, dy);
          if (d <= 0) return;
          const next = clamp(
            (g.current.scale * d) / g.current.pinch,
            MIN_SCALE,
            MAX_SCALE,
          );
          g.current.pinch = d;
          g.current.scale = next;
          setScale(next);
          if (next <= MIN_SCALE) {
            g.current.pan = { x: 0, y: 0 };
            setPan({ x: 0, y: 0 });
          }
        } else if (t.length === 1 && g.current.scale > MIN_SCALE) {
          const m = maxPan(g.current.scale);
          const p = {
            x: clamp(g.current.panStart.x + gs.dx, -m.x, m.x),
            y: clamp(g.current.panStart.y + gs.dy, -m.y, m.y),
          };
          g.current.pan = p;
          setPan(p);
        }
      },
      onPanResponderRelease: () => {
        g.current.pinch = 0;
        const now = Date.now();
        // Chạm 2 lần liên tiếp: bật/tắt zoom (chỉ khi đứng yên).
        if (!g.current.moved && now - g.current.lastTap < 280) {
          const next =
            g.current.scale > MIN_SCALE ? MIN_SCALE : DOUBLE_TAP_SCALE;
          g.current.scale = next;
          setScale(next);
          g.current.pan = { x: 0, y: 0 };
          setPan({ x: 0, y: 0 });
          g.current.lastTap = 0;
        } else if (!g.current.moved) {
          g.current.lastTap = now;
        }
      },
    }),
  ).current;

  const go = (dir: 1 | -1) => {
    const next = clamp(page + dir, 0, urls.length - 1);
    setPage(next);
    setScale(MIN_SCALE);
    setPan({ x: 0, y: 0 });
    g.current.scale = MIN_SCALE;
    g.current.pan = { x: 0, y: 0 };
    g.current.panStart = { x: 0, y: 0 };
  };

  const current = urls[page] ?? null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.bg} accessibilityViewIsModal>
        <View style={[styles.top, { paddingTop: insets.top + spacing.xl }]}>
          <View style={styles.counter}>
            <Text style={styles.counterText}>
              {urls.length > 0 ? `${page + 1}/${urls.length}` : "0/0"}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeBtn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Đóng xem ảnh"
          >
            <XMark size={14} color={colors.surface} />
          </TouchableOpacity>
        </View>

        <View style={styles.stage} {...responder.panHandlers}>
          {current ? (
            <View
              style={[
                styles.frame,
                {
                  width,
                  transform: [
                    { scale },
                    { translateX: pan.x },
                    { translateY: pan.y },
                  ],
                },
              ]}
            >
              <CachedImage
                source={{ uri: current }}
                style={styles.img}
                contentFit="contain"
              />
            </View>
          ) : null}
        </View>

        {urls.length > 1 && (
          <>
            <TouchableOpacity
              onPress={() => go(-1)}
              disabled={page <= 0}
              style={[styles.arrow, styles.arrowLeft, page <= 0 && styles.arrowOff]}
              accessibilityRole="button"
              accessibilityLabel="Ảnh trước"
              accessibilityState={{ disabled: page <= 0 }}
            >
              <Chevron direction="left" size={15} color={colors.surface} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => go(1)}
              disabled={page >= urls.length - 1}
              style={[styles.arrow, styles.arrowRight, page >= urls.length - 1 && styles.arrowOff]}
              accessibilityRole="button"
              accessibilityLabel="Ảnh tiếp"
              accessibilityState={{ disabled: page >= urls.length - 1 }}
            >
              <Chevron direction="right" size={15} color={colors.surface} />
            </TouchableOpacity>
          </>
        )}

        <Text style={[styles.hint, { paddingBottom: insets.bottom + spacing.xl }]}>Chụm 2 ngón để phóng to · chạm 2 lần để thu/phóng</Text>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // Scrim tối để ảnh nổi bật (ngoại lệ có chủ ý: viewer ảnh chuẩn).
  bg: { flex: 1, backgroundColor: "rgba(6,40,42,0.94)" },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    minWidth: 0,
  },
  counter: {
    backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 999,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    justifyContent: "center",
  },
  counterText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.surface,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  closeBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  stage: { flex: 1, alignItems: "center", justifyContent: "center" },
  frame: { height: "100%" },
  img: { width: "100%", height: "100%" },
  arrow: {
    position: "absolute",
    top: "45%",
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  arrowLeft: { left: spacing.md },
  arrowRight: { right: spacing.md },
  arrowOff: { opacity: 0.3 },
  hint: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
});
