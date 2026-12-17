/** Calls back when an element enters/leaves the viewport or the tab is
 * hidden/shown, so live visuals can stop their analysers and animation
 * loops entirely while nobody can see them. */
export function observeVisibility(element: Element, onChange: (visible: boolean) => void) {
  let intersecting = false;
  const report = () => onChange(intersecting && !document.hidden);
  const observer = new IntersectionObserver(([entry]) => {
    intersecting = entry.isIntersecting;
    report();
  });
  observer.observe(element);
  document.addEventListener("visibilitychange", report);
  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", report);
  };
}
