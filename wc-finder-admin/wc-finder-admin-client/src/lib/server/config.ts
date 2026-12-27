function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

export const serverConfig = {
  get adminApiUrl(): string {
    return trimTrailingSlash(process.env.ADMIN_API_URL?.trim() || "http://localhost:5080");
  },
  get wcFinderApiUrl(): string {
    return trimTrailingSlash(process.env.WC_FINDER_API_URL?.trim() || "http://localhost:8000");
  },
  get cookieSecure(): boolean {
    const raw = process.env.ADMIN_COOKIE_SECURE?.trim().toLowerCase();
    if (raw === "true") {
      return true;
    }
    if (raw === "false") {
      return false;
    }
    return process.env.NODE_ENV === "production";
  },
};
