import { shortId } from "./format";
import type { UserListItem } from "./types";

export const USER_PAGE_SIZE = 20;

export interface UserPaging {
  page: number;
  pageSize: number;
}

export function buildUserSearchParams(
  q: string,
  paging?: UserPaging,
): URLSearchParams {
  const params = new URLSearchParams();
  const trimmed = q.trim();
  if (trimmed) {
    params.set("q", trimmed);
  }
  if (paging) {
    params.set("page", String(paging.page));
    params.set("pageSize", String(paging.pageSize));
  }
  return params;
}

export function userDisplayName(
  user: Pick<UserListItem, "id" | "name" | "email">,
): string {
  const name = user.name?.trim();
  if (name) {
    return name;
  }
  const email = user.email.trim();
  if (email) {
    return email;
  }
  return `Người dùng #${shortId(user.id, 8)}`;
}
