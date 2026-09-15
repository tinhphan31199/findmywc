import { useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { colors, spacing } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Settings">;

export function SettingsScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [push, setPush] = useState(true);
  const [suggest, setSuggest] = useState(false);
  const [dark, setDark] = useState(false);

  const soon = (label: string) =>
    Alert.alert(label, "Tính năng sắp ra mắt.");

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12}>
          <Text style={styles.back}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Cài đặt</Text>
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        <Text style={styles.group}>Tài khoản</Text>
        <Row label="Thông tin cá nhân" onPress={() => soon("Thông tin cá nhân")} />
        <Row label="Đổi mật khẩu" onPress={() => soon("Đổi mật khẩu")} />

        <Text style={styles.group}>Thông báo</Text>
        <ToggleRow label="Thông báo đẩy" value={push} onChange={setPush} />
        <ToggleRow label="Gợi ý địa điểm" value={suggest} onChange={setSuggest} />

        <Text style={styles.group}>Ứng dụng</Text>
        <Row label="Ngôn ngữ" onPress={() => soon("Ngôn ngữ")} />
        <ToggleRow label="Chế độ tối" value={dark} onChange={setDark} />
        <Row label="Đơn vị khoảng cách" onPress={() => soon("Đơn vị khoảng cách")} />

        <Text style={styles.group}>Khác</Text>
        <Row label="Điều khoản sử dụng" onPress={() => soon("Điều khoản sử dụng")} />
        <Row label="Chính sách bảo mật" onPress={() => soon("Chính sách bảo mật")} />
        <Row label="Phiên bản 1.0.0" onPress={() => soon("Phiên bản 1.0.0")} />
      </ScrollView>
    </View>
  );
}

function Row({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.chev}>›</Text>
    </TouchableOpacity>
  );
}

function ToggleRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.primary, false: colors.line }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  back: { fontSize: 28, color: colors.ink, width: 28 },
  title: { flex: 1, fontSize: 18, fontWeight: "800", color: colors.ink },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  group: {
    fontSize: 10,
    fontWeight: "800",
    color: colors.primary,
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
    textTransform: "uppercase",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  rowLabel: { flex: 1, fontSize: 12, color: colors.ink },
  chev: { fontSize: 18, color: colors.muted },
});
