import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ResolvedPlace } from "../types";
import { colors, fonts, scrim, spacing } from "../theme";
import { ArtIcon } from "./ArtIcon";
import { XMark } from "./icons";

function samePlace(a: ResolvedPlace | null, b: ResolvedPlace): boolean {
  if (!a) return false;
  return (
    Math.abs(a.latitude - b.latitude) < 0.0001 &&
    Math.abs(a.longitude - b.longitude) < 0.0001
  );
}

// Bottom sheet chọn 1 trong các địa điểm trùng tên. Nội dung chỉ mở khi
// người dùng chạm thanh "WC quanh địa điểm" nên không chiếm chỗ thường trực.
export function PlacePickerSheet({
  visible,
  places,
  selected,
  onSelect,
  onClose,
}: {
  visible: boolean;
  places: ResolvedPlace[];
  selected: ResolvedPlace | null;
  onSelect: (place: ResolvedPlace) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.bg}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Đóng danh sách địa điểm"
        />
        <View
          style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}
          accessibilityViewIsModal
        >
          <View style={styles.handle} />
          <View style={styles.headRow}>
            <View style={styles.headTexts}>
              <Text style={styles.title}>Chọn địa điểm</Text>
              <Text style={styles.subtitle}>
                {places.length} địa điểm cùng tên · chọn nơi muốn xem WC quanh đó
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Đóng danh sách địa điểm"
            >
              <XMark size={12} color={colors.ink} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.list}
            accessibilityRole="radiogroup"
          >
            {places.map((p, idx) => {
              const isSelected = samePlace(selected, p);
              return (
                <TouchableOpacity
                  key={`${p.latitude.toFixed(5)}:${p.longitude.toFixed(5)}:${idx}`}
                  onPress={() => onSelect(p)}
                  activeOpacity={0.8}
                  style={[styles.row, isSelected && styles.rowOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${p.name}${
                    p.address ? `, ${p.address}` : ""
                  }${isSelected ? ". Đang chọn" : ""}`}
                >
                  <View style={styles.pin}>
                    <ArtIcon name="pin" size={18} />
                  </View>
                  <View style={styles.rowBody}>
                    <Text style={styles.rowName} numberOfLines={2}>
                      {p.name}
                    </Text>
                    {p.address ? (
                      <Text style={styles.rowAddress} numberOfLines={2}>
                        {p.address}
                      </Text>
                    ) : null}
                  </View>
                  <View style={[styles.radio, isSelected && styles.radioOn]}>
                    {isSelected ? <View style={styles.radioDot} /> : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: {
    flex: 1,
    backgroundColor: scrim.ink45,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    maxHeight: "80%",
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: 99,
    backgroundColor: colors.aqua,
    alignSelf: "center",
    marginBottom: spacing.sm,
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  headTexts: { flex: 1, minWidth: 0, gap: 2 },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  subtitle: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  list: { gap: spacing.sm, paddingBottom: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 60,
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
  },
  rowOn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.primaryDark,
  },
  pin: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  rowName: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  rowAddress: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  radioOn: { borderColor: colors.primaryDark },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primaryDark,
  },
});
