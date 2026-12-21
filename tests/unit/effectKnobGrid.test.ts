import { describe, expect, it } from "vitest";
import { balancedKnobColumns } from "../../src/components/effectKnobGrid";

describe("balancedKnobColumns", () => {
  it("keeps up to five knobs in one row", () => {
    expect([1, 2, 3, 4, 5].map(balancedKnobColumns)).toEqual([1, 2, 3, 4, 5]);
  });

  it("balances rows beyond five with no orphan knob", () => {
    // 6 = 3+3, 7 = 4+3, 8 = 4+4, 9 = 5+4, 10 = 5+5
    expect([6, 7, 8, 9, 10].map(balancedKnobColumns)).toEqual([3, 4, 4, 5, 5]);
  });

  it("keeps balancing into more rows past ten", () => {
    // 11 = 4+4+3, 12 = 4+4+4, 15 = 5+5+5, 16 = 4+4+4+4
    expect([11, 12, 15, 16].map(balancedKnobColumns)).toEqual([4, 4, 5, 4]);
  });
});
