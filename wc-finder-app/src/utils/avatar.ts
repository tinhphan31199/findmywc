import { colors } from "../theme";

// Avatar pastel theo tên: humanize + rhythm, thay vì một màu đơn điệu.
export function avatarTile(name: string): string {
  const tiles = [
    colors.accentSoft,
    colors.mintBg,
    colors.skySoft,
    colors.peach,
    colors.blush,
    colors.lilac,
  ];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 997;
  return tiles[h % tiles.length];
}
