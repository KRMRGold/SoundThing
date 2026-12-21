import { visualRefreshInterval } from "./adaptivePerformance";

// One visibility observer and frame loop. Only visual work belongs here:
// audio, recording and transport must continue when the tab is hidden.
type Job = { draw: () => void; interval: number; last: number; sleep?: () => void };
const jobs = new Map<Element, Job>();
const visible = new Set<Job>();
let observer: IntersectionObserver | undefined;
let frame = 0;

function paint(now: number) {
  frame = visible.size ? requestAnimationFrame(paint) : 0;
  if (document.hidden) return;
  for (const job of visible) {
    if (now - job.last < visualRefreshInterval(job.interval) - 1) continue;
    job.last = now;
    job.draw();
  }
}

function suspend(job: Job) {
  if (visible.delete(job)) job.sleep?.();
  if (!visible.size && frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
}

export function watchVisual(element: Element, draw: () => void, interval = 0, sleep?: () => void) {
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) {
      const job = jobs.get(entry.target);
      if (!job) continue;
      if (!entry.isIntersecting) suspend(job);
      else {
        job.last = -Infinity;
        visible.add(job);
      }
    }
    if (!frame && visible.size) frame = requestAnimationFrame(paint);
  });
  const job = { draw, interval, last: -Infinity, sleep };
  jobs.set(element, job);
  observer.observe(element);
  return () => {
    observer?.unobserve(element);
    jobs.delete(element);
    suspend(job);
  };
}
