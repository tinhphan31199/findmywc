import { forwardRef, useMemo } from "react";
import { StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import BottomSheet, { BottomSheetView } from "@gorhom/bottom-sheet";
import { colors, spacing } from "../theme";
import { useMapStore } from "../stores/mapStore";
import type { NearbyFilters } from "../types";

const RADII = [500, 1000, 2000, 5000];

// Spec section 19 filter sheet.
export const FilterSheet = forwardRef<BottomSheet, { onClose: () => void }>(
  function FilterSheet({ onClose }, ref) {
    const snapPoints = useMemo(() => ["70%"], []);
    const filters = useMapStore((s) => s.filters);
    const setFilters = useMapStore((s) => s.setFilters);

    const toggle = (key: "free_only" | "wheelchair" | "open_now") =>
      setFilters({
        [key]: filters[key] ? undefined : true,
      } as Partial<NearbyFilters>);

    return (
      <BottomSheet ref={ref} index={-1} snapPoints={snapPoints} enablePanDownToClose>
        <BottomSheetView style={styles.body}>
          <Text style={styles.title}>Bộ lọc</Text>

          <Text style={styles.group}>Khoảng cách</Text>
          <View style={styles.chips}>
            {RADII.map((r) => (
              <TouchableOpacity
                key={r}
                onPress={() => setFilters({ radius: r })}
                style={[styles.chip, filters.radius === r && styles.chipOn]}
              >
                <Text
                  style={[
                    styles.chipText,
                    filters.radius === r && styles.chipTextOn,
                  ]}
                >
                  {r >= 1000 ? `${r / 1000}km` : `${r}m`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.group}>Tiện ích</Text>
          {(
            [
              ["free_only", "Miễn phí"],
              ["wheelchair", "Xe lăn"],
              ["open_now", "Đang mở"],
            ] as const
          ).map(([key, label]) => (
            <View style={styles.switchRow} key={key}>
              <Text style={styles.switchLabel}>{label}</Text>
              <Switch
                value={!!filters[key]}
                onValueChange={() => toggle(key)}
                trackColor={{ true: colors.accent }}
              />
            </View>
          ))}

          <Text style={styles.group}>Giới tính</Text>
          <View style={styles.chips}>
            {["male", "female", "unisex"].map((g) => (
              <TouchableOpacity
                key={g}
                onPress={() => setFilters({ gender: filters.gender === g ? undefined : g })}
                style={[styles.chip, filters.gender === g && styles.chipOn]}
              >
                <Text
                  style={[
                    styles.chipText,
                    filters.gender === g && styles.chipTextOn,
                  ]}
                >
                  {g === "male" ? "Nam" : g === "female" ? "Nữ" : "Unisex"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity onPress={onClose} style={styles.apply}>
            <Text style={styles.applyText}>Áp dụng</Text>
          </TouchableOpacity>
        </BottomSheetView>
      </BottomSheet>
    );
  },
);

const styles = StyleSheet.create({
  body: { padding: spacing.xl, gap: spacing.sm },
  title: { fontSize: 20, fontWeight: "800", color: colors.ink },
  group: { marginTop: spacing.md, fontSize: 14, fontWeight: "700", color: colors.body },
  chips: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  chip: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  chipOn: { backgroundColor: colors.accentDark, borderColor: colors.accentDark },
  chipText: { color: colors.ink, fontWeight: "600" },
  chipTextOn: { color: "#ffffff" },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.xs,
  },
  switchLabel: { fontSize: 15, color: colors.ink },
  apply: {
    marginTop: spacing.lg,
    backgroundColor: colors.accentDark,
    borderRadius: 999,
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  applyText: { color: "#ffffff", fontWeight: "700", fontSize: 16 },
});
