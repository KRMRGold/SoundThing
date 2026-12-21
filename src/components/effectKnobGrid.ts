// Smart effect-knob griding: balanced rows instead of one long row with an
// orphan underneath. Up to five knobs sit in one row; beyond that the knobs
// split into rows as evenly as possible (6 = 3+3, 7 = 4+3, 8 = 4+4,
// 9 = 5+4, 10 = 5+5, then three rows, and so on). The playground
// "max knobs per row" setting caps the result in CSS, so lowering it still
// wraps sooner; raising it never un-balances a card.
export function balancedKnobColumns(count: number): number {
  if (count <= 5) return Math.max(1, count);
  const rows = Math.ceil(count / 5);
  return Math.ceil(count / rows);
}
