import { expect, test, vi } from "vitest";
import { watchVisual } from "../../src/visualScheduler";

test("visible jobs share one frame, sleep offscreen and resume immediately", () => {
  let observe!: (entries: { target: Element; isIntersecting: boolean }[]) => void;
  let frame!: (time: number) => void;
  const request = vi.fn((callback: typeof frame) => { frame = callback; return 5; });
  const cancel = vi.fn();
  vi.stubGlobal("document", { hidden: false });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: typeof observe) { observe = callback; }
    observe() {}
    unobserve() {}
  });
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  const a = {} as Element, b = {} as Element;
  const fast = vi.fn(), slow = vi.fn(), sleep = vi.fn();
  const stopA = watchVisual(a, fast);
  const stopB = watchVisual(b, slow, 100, sleep);
  try {
    expect(request).not.toHaveBeenCalled();
    observe([a, b].map(target => ({ target, isIntersecting: true })));
    expect(request).toHaveBeenCalledTimes(1);
    frame(0);
    frame(20);
    expect(fast).toHaveBeenCalledTimes(2);
    expect(slow).toHaveBeenCalledTimes(1);
    observe([{ target: b, isIntersecting: false }]);
    expect(sleep).toHaveBeenCalledOnce();
    frame(40);
    expect(slow).toHaveBeenCalledTimes(1);
    observe([{ target: b, isIntersecting: true }]);
    frame(50);
    expect(slow).toHaveBeenCalledTimes(2);
  } finally {
    stopA();
    stopB();
    vi.unstubAllGlobals();
  }
  expect(cancel).toHaveBeenCalledWith(5);
});
