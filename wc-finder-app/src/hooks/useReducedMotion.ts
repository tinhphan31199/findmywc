import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

let reduced = false;
let generation = 0;
let subscription: ReturnType<typeof AccessibilityInfo.addEventListener> | null = null;
const listeners = new Set<() => void>();

function publish(value: boolean) {
  if (value === reduced) return;
  reduced = value;
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (!subscription) {
    const initialGeneration = ++generation;
    subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      generation++;
      publish(value);
    });
    AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (generation === initialGeneration) publish(value);
    }).catch(() => {});
  }
  return () => {
    listeners.delete(notify);
    if (listeners.size === 0) {
      generation++;
      subscription?.remove();
      subscription = null;
    }
  };
}

const getSnapshot = () => reduced;

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
