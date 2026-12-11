export interface Notice {
  id: string;
  title: string;
  body: string;
  time: string;
  // Epoch ms: item lưu máy hiển thị lại "x phút/giờ trước" thay vì "Vừa xong".
  createdAt?: number;
  kind: "pin" | "bell";
  unread: boolean;
  // Deep-link: tap noti WC thì mở thẳng Detail (không có thì chỉ markRead).
  toiletId?: string;
}
