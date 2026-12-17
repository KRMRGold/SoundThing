import { expect, test } from "vitest";
import { feedbackRoutes, routeKey, usesMultiRouting, validateRouting, defaultFilter, defaultDelay } from "../../src/audio/routing";

const graph = {
  filters: [{ id: "f1", name: "Filter 1", position: { x: 0, y: 0 }, settings: defaultFilter }],
  delays: [{ id: "d1", name: "Delay 1", position: { x: 0, y: 0 }, settings: defaultDelay }],
  routes: [
    { soundId: "s1", filterId: "f1" },
    { soundId: "s1", filterId: "d1" },
    { soundId: "d1", filterId: "d1" },
    { soundId: "f1", filterId: "d1" },
    { soundId: "d1", filterId: "f1" },
  ],
  masterSends: ["d1"],
};

test("fan-out, fan-in, self and cross feedback validate", () => {
  expect(validateRouting(graph, new Set(["s1"]))).toMatchObject(graph);
  expect(usesMultiRouting(graph)).toBe(true);
});

test("feedback routes are exactly the cycle-closing routes", () => {
  const feedback = feedbackRoutes(graph.routes);
  expect(feedback.has(routeKey("d1", "d1"))).toBe(true);
  expect(feedback.has(routeKey("f1", "d1"))).toBe(true);
  expect(feedback.has(routeKey("d1", "f1"))).toBe(true);
  expect(feedback.has(routeKey("s1", "f1"))).toBe(false);
  expect(feedback.has(routeKey("s1", "d1"))).toBe(false);
});

test("duplicate routes and invalid master sends are rejected", () => {
  const dup = { ...graph, routes: [...graph.routes, { soundId: "s1", filterId: "f1" }] };
  expect(() => validateRouting(dup, new Set(["s1"]))).toThrow(/invalid audio connection/);
  expect(() => validateRouting({ ...graph, masterSends: ["missing"] }, new Set(["s1"]))).toThrow(/invalid audio connection/);
  expect(() => validateRouting({ ...graph, routes: [{ soundId: "s1", filterId: "missing" }] }, new Set(["s1"])))
    .toThrow(/invalid audio connection/);
});

test("legacy mode rejects fan-out and cycles", () => {
  expect(() => validateRouting(graph, new Set(["s1"]), new Set(["s1"]), true, true, true, true, true, true, false)).toThrow();
  const legacy = { filters: graph.filters, routes: [{ soundId: "s1", filterId: "f1" }] };
  expect(validateRouting(legacy, new Set(["s1"]), new Set(["s1"]), true, true, true, true, true, true, false)).toMatchObject(legacy);
  expect(usesMultiRouting(legacy)).toBe(false);
});
