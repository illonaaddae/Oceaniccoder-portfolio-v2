import { useEffect, useRef, useState } from "react";

/**
 * True once the element comes within `margin` of the viewport, so a section
 * can load its code or data just before it's seen. Without
 * IntersectionObserver it is true at once.
 */
export function useNear<T extends Element>(margin = "600px") {
  const ref = useRef<T | null>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [margin, near]);
  return { ref, near };
}
