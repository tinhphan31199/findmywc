import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

// Người dùng bật "giảm chuyển động" trong hệ điều hành -> các micro-animation
// nên bỏ qua (hook theo dõi thay đổi runtime, không chỉ lúc mount).
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (mounted) setReduced(value);
    });
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return reduced;
}
