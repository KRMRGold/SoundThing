import { expect, test } from "vitest";
import { defaultComb, defaultFormant, validComb, validFormant, formantFrequencies } from "../../src/audio/creativeFilterSettings";
test("creative filter controls are bounded and vowel shifts preserve ratios", () => {
  expect(validComb(defaultComb)).toBe(true);
  expect(validComb({...defaultComb, feedback:100})).toBe(false);
  expect(validComb({...defaultComb,frequency:0})).toBe(false);
  expect(validFormant(defaultFormant)).toBe(true);
  expect(validFormant({...defaultFormant,vowel:5})).toBe(false);
  const a = formantFrequencies(defaultFormant), e = formantFrequencies({...defaultFormant,vowel:1});
  const middle = formantFrequencies({...defaultFormant,vowel:0.5});
  for(let i=0;i<3;i++) {
    expect(middle[i]).toBeCloseTo(Math.sqrt(a[i]*e[i]));
    expect(formantFrequencies({...defaultFormant,shift:12})[i]).toBeCloseTo(2*a[i]);
  }
});
