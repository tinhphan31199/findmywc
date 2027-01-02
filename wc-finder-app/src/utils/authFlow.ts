export type PendingAuthAction = () => void;

let pendingAuthAction: PendingAuthAction | null = null;

export function setPendingAuthAction(action: PendingAuthAction | null): void {
  pendingAuthAction = action;
}

export function clearPendingAuthAction(): void {
  pendingAuthAction = null;
}

export function takePendingAuthAction(): PendingAuthAction | null {
  const action = pendingAuthAction;
  pendingAuthAction = null;
  return action;
}

export function schedulePendingAuthAction(
  action: PendingAuthAction | null,
  delay = 220,
): void {
  if (!action) return;
  setTimeout(action, delay);
}

type AuthReturnPlan =
  | { type: "pop"; count: number }
  | { type: "resetMain" };

interface RouteLike {
  name?: string;
}

interface AuthNavigation {
  getState: () => { routes: RouteLike[] } | undefined;
  pop: (count?: number) => void;
  reset: (state: { index: number; routes: { name: "Main" }[] }) => void;
}

const AUTH_ROUTES = new Set(["Login", "Register", "Forgot"]);
const ENTRY_ONLY_ROUTES = new Set(["Splash", "Onboarding"]);

export function planAuthReturn(routes: RouteLike[]): AuthReturnPlan {
  let end = routes.length;
  while (end > 0 && AUTH_ROUTES.has(routes[end - 1]?.name ?? "")) {
    end -= 1;
  }
  const base = end > 0 ? routes[end - 1] : null;
  if (!base || ENTRY_ONLY_ROUTES.has(base.name ?? "")) {
    return { type: "resetMain" };
  }
  const count = routes.length - end;
  return count > 0 ? { type: "pop", count } : { type: "resetMain" };
}

export function leaveAuthFlow(navigation: AuthNavigation): void {
  const routes = navigation.getState()?.routes ?? [];
  const plan = planAuthReturn(routes);
  if (plan.type === "pop") {
    navigation.pop(plan.count);
    return;
  }
  navigation.reset({ index: 0, routes: [{ name: "Main" }] });
}
