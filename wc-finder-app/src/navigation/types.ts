export type RootStackParamList = {
  Splash: undefined;
  Onboarding: undefined;
  Login: { reason?: "expired"; email?: string } | undefined;
  Register: undefined;
  Forgot: undefined;
  Main: undefined;
  Search: { q?: string } | undefined;
  Detail: { id: string };
  Directions: { id: string };
  Checkin: undefined;
  AffiliateDiscover: undefined;
  AffiliateProduct: { id: string };
  Settings: undefined;
  History: undefined;
  Leaderboard: undefined;
  Help: undefined;
  Legal: { doc: "terms" | "privacy" };
};
