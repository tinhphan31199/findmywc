import { memo, useCallback } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { PlaceCard } from "./PlaceCard";
import type { RootStackParamList } from "../navigation/types";
import { useFavorites } from "../stores/favorites";
import { requireLogin } from "../utils/requireAuth";
import type { NearbyToilet } from "../types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

// Specbuild §1: row memo + hooks nội bộ (navigation/favorite) nên
// select marker, di route, mở sheet... không render lại cả list.
// Props chỉ là object toilet từ React Query cache (giữ identity
// giữa các render không liên quan) -> memo phát huy tác dụng.
export const PlaceRow = memo(function PlaceRow({
  toilet,
  etaMinutes,
}: {
  toilet: NearbyToilet;
  etaMinutes?: number;
}) {
  const navigation = useNavigation<Nav>();
  const isFavorite = useFavorites((s) => s.ids.has(toilet.id));
  const toggleFav = useFavorites((s) => s.toggle);
  const guardFav = useCallback(() => {
    if (!requireLogin(() => navigation.navigate("Login"), "lưu địa điểm yêu thích"))
      return;
    toggleFav(toilet);
  }, [navigation, toggleFav, toilet]);
  const openDetail = useCallback(() => {
    navigation.navigate("Detail", { id: toilet.id });
  }, [navigation, toilet.id]);
  return (
    <PlaceCard
      toilet={toilet}
      etaMinutes={etaMinutes}
      onPress={openDetail}
      isFavorite={isFavorite}
      onToggleFavorite={guardFav}
    />
  );
});
