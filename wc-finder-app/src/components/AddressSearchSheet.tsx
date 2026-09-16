import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { toiletApi } from "../services/toilets";
import { ADDRESS_SEARCH_MAX } from "../utils/validation";
import { colors, fonts, spacing } from "../theme";
import type { AiScannedToilet } from "../types";

export interface AddressPick {
  latitude: number;
  longitude: number;
  id?: string | null;
  name?: string | null;
}

// Tọa độ BE trả về dạng [lat, lng] (đã chuẩn hoá). Trả null nếu thiếu.
// Giữ lại id (nếu có) để HomeScreen highlight đúng pin nearby khi focus.
export function parseAddressCoords(item: AiScannedToilet): AddressPick | null {
  const c = item.coordinates;
  if (!Array.isArray(c) || c.length < 2) return null;
  const lat = Number(c[0]);
  const lng = Number(c[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return {
    latitude: lat,
    longitude: lng,
    id: item.id ?? null,
    name: item.name ?? item.address ?? null,
  };
}

export function AddressSearchSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (pick: AddressPick) => void;
}) {
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<AiScannedToilet[]>([]);
  const [searched, setSearched] = useState(false);

  const search = async () => {
    const q = address.trim().slice(0, ADDRESS_SEARCH_MAX);
    if (q.length < 2) {
      setError(
        q ? "Địa chỉ quá ngắn, nhập chi tiết hơn." : "Vui lòng nhập địa chỉ.",
      );
      return;
    }
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      // Gọi API Gemini qua BE: tìm WC quanh địa chỉ, mỗi item kèm tọa độ.
      const res = await toiletApi.aiScan(q, undefined, undefined, 10);
      setItems(res.items ?? []);
      setSearched(true);
      if ((res.items ?? []).length === 0) {
        setError("Gemini không tìm thấy WC nào quanh địa chỉ này.");
      }
    } catch {
      setSearched(true);
      setItems([]);
      setError("Tìm WC thất bại. Kiểm tra mạng/BE rồi thử lại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={styles.dismiss}
          activeOpacity={1}
          onPress={onClose}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={0}
        >
          {/* SafeArea các cạnh dưới/trái/phải: ôm tai thỏ + thanh gesture,
              kể cả khi bàn phím mở (Android Modal không tự co). */}
          <SafeAreaView edges={["bottom", "left", "right"]} style={styles.sheet}>
            <View style={styles.head}>
              <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
                Tìm WC theo địa chỉ
              </Text>
              <TouchableOpacity onPress={onClose} hitSlop={12}>
                <Text style={styles.close}>✕</Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.input}
              placeholder="VD: Chợ Bến Thành, Quận 1, TP.HCM"
              placeholderTextColor={colors.muted}
              value={address}
              onChangeText={setAddress}
              returnKeyType="search"
              maxLength={ADDRESS_SEARCH_MAX}
              onSubmitEditing={search}
              autoFocus
            />

            <TouchableOpacity
              onPress={search}
              activeOpacity={0.85}
              style={[styles.find, loading && styles.findOff]}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.findText}>Tìm WC bằng AI</Text>
              )}
            </TouchableOpacity>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            {searched && !loading && !error && items.length > 0 && (
              <Text style={styles.count}>
                Tìm thấy {items.length} WC — chạm để xem trên bản đồ
              </Text>
            )}

            <FlatList
              data={items}
              keyExtractor={(it, i) => `${it.id ?? it.name ?? "wc"}-${i}`}
              style={[styles.list, searched && styles.listTall]}
              contentContainerStyle={styles.listPad}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                searched && !loading && !error ? (
                  <Text style={styles.empty}>
                    Chưa có kết quả. Thử địa chỉ chi tiết hơn.
                  </Text>
                ) : null
              }
              renderItem={({ item }) => {
                const target = parseAddressCoords(item);
                return (
                  <TouchableOpacity
                    style={[styles.item, !target && styles.itemNoCoords]}
                    activeOpacity={0.7}
                    disabled={!target}
                    onPress={() => target && onPick(target)}
                  >
                    <Text style={styles.name} numberOfLines={2}>
                      🚻 {item.name ?? "WC"}
                    </Text>
                    {!!item.address && (
                      <Text style={styles.line} numberOfLines={3}>
                        📍 {item.address}
                      </Text>
                    )}
                    {!!item.opening_hours && (
                      <Text style={styles.line} numberOfLines={2}>
                        🕐 {item.opening_hours}
                      </Text>
                    )}
                    {!!item.description && (
                      <Text style={styles.line} numberOfLines={4}>
                        📝 {item.description}
                      </Text>
                    )}
                    {target ? (
                      <>
                        <Text style={styles.coords}>
                          {target.latitude.toFixed(6)},{" "}
                          {target.longitude.toFixed(6)}
                        </Text>
                        <Text style={styles.go}>Xem trên bản đồ ›</Text>
                      </>
                    ) : (
                      <Text style={styles.noCoords}>Chưa có tọa độ</Text>
                    )}
                  </TouchableOpacity>
                );
              }}
            />
          </SafeAreaView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  dismiss: { flex: 1, minHeight: 40 },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.md,
    maxHeight: "85%",
    minWidth: 0,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  title: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 17, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink },
  close: {includeFontPadding: false, textAlignVertical: "center", fontSize: 16, lineHeight: 22, color: colors.muted, width: 24, textAlign: "center", flexShrink: 0 },
  input: {
    includeFontPadding: false,
    textAlignVertical: "center",
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: 14,
    color: colors.ink,
    minWidth: 0,
  },
  find: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  findOff: { opacity: 0.7 },
  findText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 12 },
  count: {includeFontPadding: false, textAlignVertical: "center", color: colors.muted, fontSize: 12, lineHeight: 16, fontWeight: "600", fontFamily: fonts.semiBold },
  list: { minHeight: 40 },
  listTall: { minHeight: 320 },
  listPad: { gap: spacing.md, paddingBottom: spacing.sm },
  empty: { color: colors.muted, fontSize: 12, textAlign: "center" },
  item: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: spacing.lg,
    gap: 6,
    minWidth: 0,
    minHeight: 148,
  },
  itemNoCoords: { opacity: 0.7 },
  name: {includeFontPadding: false, textAlignVertical: "center", fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, fontSize: 15, lineHeight: 22, flexShrink: 1 },
  line: {includeFontPadding: false, color: colors.body, fontSize: 13, flexShrink: 1, lineHeight: 18 },
  coords: {includeFontPadding: false, textAlignVertical: "center", color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 2, flexShrink: 1 },
  go: {includeFontPadding: false, textAlignVertical: "center", color: colors.primary, fontSize: 13, lineHeight: 18, fontWeight: "700", fontFamily: fonts.bold, marginTop: 6 },
  noCoords: {includeFontPadding: false, textAlignVertical: "center", color: colors.muted, fontSize: 12, lineHeight: 16, marginTop: 6 },
});
