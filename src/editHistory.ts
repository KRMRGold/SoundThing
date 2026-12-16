export const historyLimit = 200;
export type HistoryDirection = "undo" | "redo";

export class EditHistory<T> {
  private past: T[] = [];
  private future: T[] = [];
  private group: symbol | undefined;

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  record(previous: T, group?: symbol) {
    if (group !== undefined && group === this.group) return;
    this.past.push(previous);
    if (this.past.length > historyLimit) this.past.shift();
    this.future.length = 0;
    this.group = group;
  }

  step(direction: HistoryDirection, current: T) {
    const [from, to] = direction === "undo" ? [this.past, this.future] : [this.future, this.past];
    if (!from.length) return undefined;
    const next = from.pop()!;
    to.push(current);
    this.group = undefined;
    return next;
  }

  snapshots() {
    return [...this.past, ...this.future];
  }

  clear() {
    this.past.length = 0;
    this.future.length = 0;
    this.group = undefined;
  }
}
