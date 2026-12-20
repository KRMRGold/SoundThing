import { expect, test } from "vitest";
import { MixHistory } from "../../src/audio/mixHistory";

test("recent mix preserves stereo, rests, rolling boundaries and project isolation", () => {
  const clock = { currentTime: 0, sampleRate: 1 };
  const history = new MixHistory();
  history.attach(clock as BaseAudioContext);
  const push = (frame: number, samples: number[]) => history.push({ frame,
    left: Float32Array.from(samples), right: Float32Array.from(samples, x => -x) });
  push(0, [1, 2, 3]);
  push(5, [4]);
  const frozen = history.snapshot()!;
  expect([...frozen.channels[0]]).toEqual([1, 2, 3, 0, 0, 4]);
  push(61, [5]);
  expect(history.snapshot()!.channels[1]).toHaveLength(60);
  expect(history.snapshot()!.channels[1][0]).toBe(-3);
  expect(frozen.channels[0][0]).toBe(1);
  clock.currentTime = 62;
  history.clear();
  push(60, [1, 2]);
  expect(history.snapshot()).toBeUndefined();
  push(61, [3, 4]);
  expect([...history.snapshot()!.channels[0]]).toEqual([4]);
  clock.currentTime = 124;
  expect(history.snapshot()).toBeUndefined();
});
