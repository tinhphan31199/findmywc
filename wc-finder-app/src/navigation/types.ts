export type RootStackParamList = {
  Splash: undefined;
  Onboarding: undefined;
  Login: undefined;
  Register: undefined;
  Forgot: undefined;
  Main: undefined;
  Search: { q?: string } | undefined;
  Detail: { id: string };
  Directions: { id: string };
  Settings: undefined;
  History: undefined;
  Help: undefined;
};
