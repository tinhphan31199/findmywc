export interface Notice {
  id: string;
  title: string;
  body: string;
  time: string;
  kind: "pin" | "bell";
  unread: boolean;
  // Deep-link: tap noti WC thì mở thẳng Detail (không có thì chỉ markRead).
  toiletId?: string;
}
