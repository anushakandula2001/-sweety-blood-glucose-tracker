import { useLayoutEffect, useRef, useState } from 'react';

/** Measures an element, so that charts are drawn at their real size and text never scales. */
export function useWidth(minimum = 260) {
  const ref = useRef(null);
  const [width, setWidth] = useState(640);
  // Before the first paint, so that nobody sees a chart of the wrong size.
  useLayoutEffect(() => {
    const measure = () => setWidth(Math.max(minimum, ref.current.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [minimum]);
  return [ref, width];
}
