export interface Notice {
  id: string;
  title: string;
  body: string;
  time: string;
  kind: "pin" | "bell";
  unread: boolean;
}
