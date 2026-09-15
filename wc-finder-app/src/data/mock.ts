export interface Notice {
  id: string;
  title: string;
  body: string;
  time: string;
  kind: "pin" | "bell";
  unread: boolean;
}

// Placeholder until backend ships a notifications feed.
export const NOTICES: Notice[] = [
  {
    id: "n1",
    title: "Địa điểm mới gần bạn",
    body: "Xem thông tin chi tiết và chia sẻ trải nghiệm của bạn.",
    time: "1 giờ trước",
    kind: "pin",
    unread: true,
  },
  {
    id: "n2",
    title: "WC Công viên Tao Đàn đã mở cửa",
    body: "Xem thông tin chi tiết và chia sẻ trải nghiệm của bạn.",
    time: "2 giờ trước",
    kind: "bell",
    unread: false,
  },
  {
    id: "n3",
    title: "Cảm ơn đánh giá của bạn",
    body: "Xem thông tin chi tiết và chia sẻ trải nghiệm của bạn.",
    time: "3 giờ trước",
    kind: "bell",
    unread: false,
  },
  {
    id: "n4",
    title: "Nhắc bạn cập nhật thông tin",
    body: "Xem thông tin chi tiết và chia sẻ trải nghiệm của bạn.",
    time: "4 giờ trước",
    kind: "bell",
    unread: false,
  },
];
