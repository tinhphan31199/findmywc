import { useEffect, useRef } from "react";

// Stack các sheet đang mở (đăng ký khi open, gỡ khi close/unmount). Nút Back
// cứng chỉ có một handler duy nhất ở MainTabs; handler gọi closeTopSheetOnBack
// trước khi hỏi thoát app để Back luôn đóng sheet trên cùng thay vì mở dialog
// thoát — không phụ thuộc thứ tự đăng ký listener của BackHandler (LIFO).
const closers: (() => void)[] = [];

export function closeTopSheetOnBack(): boolean {
  const close = closers[closers.length - 1];
  if (!close) return false;
  close();
  return true;
}

export function useSheetBack(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const closer = () => closeRef.current();
    closers.push(closer);
    return () => {
      const i = closers.lastIndexOf(closer);
      if (i >= 0) closers.splice(i, 1);
    };
  }, [open]);
}
