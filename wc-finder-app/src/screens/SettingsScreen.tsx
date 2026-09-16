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
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + spacing.sm,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12}>
          <Text style={styles.back}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Cài đặt</Text>
        <View style={styles.back} />
      </View>

      {/* Pen Settings list: pad16 gap18; groups gap4; rows h38 no divider. */}
      <ScrollView
        contentContainerStyle={[
          styles.list,
          { paddingBottom: spacing.xl + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.groupBox}>
          <Text style={styles.group}>Tài khoản</Text>
          <Row label="Thông tin cá nhân" onPress={() => soon("Thông tin cá nhân")} />
          <Row label="Đổi mật khẩu" onPress={() => soon("Đổi mật khẩu")} />
        </View>

        <View style={styles.groupBox}>
          <Text style={styles.group}>Thông báo</Text>
          <ToggleRow label="Thông báo đẩy" value={push} onChange={setPush} />
          <ToggleRow label="Gợi ý địa điểm" value={suggest} onChange={setSuggest} />
        </View>

        <View style={styles.groupBox}>
          <Text style={styles.group}>Ứng dụng</Text>
          <Row label="Ngôn ngữ" onPress={() => soon("Ngôn ngữ")} />
          <ToggleRow label="Chế độ tối" value={dark} onChange={setDark} />
          <Row label="Đơn vị khoảng cách" onPress={() => soon("Đơn vị khoảng cách")} />
        </View>

        <View style={styles.groupBox}>
          <Text style={styles.group}>Khác</Text>
          <Row label="Điều khoản sử dụng" onPress={() => soon("Điều khoản sử dụng")} />
          <Row label="Chính sách bảo mật" onPress={() => soon("Chính sách bảo mật")} />
          <Row label="Phiên bản 1.0.0" onPress={() => soon("Phiên bản 1.0.0")} />
        </View>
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
      {/* Pen toggle 34x20; native Switch scaled down to match. */}
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.primary, false: colors.line }}
        style={styles.toggle}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: spacing.lg,
  },
  back: { fontSize: 22, color: colors.ink, width: 18, textAlign: "center" },
  title: { flex: 1, fontSize: 18, fontWeight: "700", color: colors.ink, textAlign: "center" },
  list: { padding: 16, gap: 18, paddingBottom: spacing.xl, flexGrow: 1, minWidth: 0 },
  groupBox: { gap: 4, minWidth: 0 },
  group: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.primary,
    flexShrink: 1,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    height: 38,
    minWidth: 0,
    gap: 8,
  },
  rowLabel: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 12, color: colors.ink },
  toggle: { transform: [{ scaleX: 0.67 }, { scaleY: 0.67 }] },
  chev: { fontSize: 14, color: colors.muted, width: 14, textAlign: "center" },
});
