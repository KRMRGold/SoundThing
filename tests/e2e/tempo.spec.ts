import { expect, test, type Locator } from "@playwright/test";
import { makeToneWav } from "../fixtures/audio";
import { dropAudio, projectAction } from "../fixtures/canvasActions";

async function fillBpm(control: Locator, bpm: string) {
  await control.fill(bpm);
  await control.press("Enter");
}

test("calculates Original BPM from the selected loop in beats or bars", async ({ page }) => {
  await page.goto("/");
  await dropAudio(page, { name: "trimmed-beats.wav", mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 3 }] })) });
  const card = page.getByRole("article", { name: "trimmed-beats.wav", exact: true });
  const start = card.getByRole("slider", { name: "Start", exact: true });
  const end = card.getByRole("slider", { name: "End", exact: true });
  await start.press("PageUp");
  for (let step = 0; step < 5; step += 1) await end.press("PageDown");
  await expect(start).toHaveValue("0.1");
  await expect(end).toHaveValue("2.5");
  await card.getByRole("combobox", { name: "Mode", exact: true }).selectOption("loop");
  await card.locator(".sample-tempo summary").press("Enter");

  const original = card.getByRole("spinbutton", { name: "Original BPM", exact: true });
  const count = card.getByRole("spinbutton", { name: "Region length", exact: true });
  const unit = card.getByRole("combobox", { name: "Region length unit", exact: true });
  const button = (bpm: number) => card.getByRole("button", { name: `Set ${bpm} BPM`, exact: true });
  await expect(count).toHaveValue("4");
  await expect(original).toHaveValue("");
  await button(100).press("Enter");
  await expect(original).toHaveValue("100");
  await expect(start).toHaveValue("0.1");
  await expect(end).toHaveValue("2.5");

  await fillBpm(card.getByRole("spinbutton", { name: "Playback BPM", exact: true }), "120");
  await unit.selectOption("bars");
  await expect(count).toHaveValue("1");
  await expect(button(100)).toBeEnabled();
  await count.fill("5");
  await expect(card.getByRole("button", { name: "Set BPM", exact: true })).toBeDisabled();
  await expect(card.getByText(/20–400 BPM/)).toBeVisible();
  await count.fill("2");
  await expect(button(200)).toBeEnabled();
  await expect(original).toHaveValue("100");
  await end.press("PageUp");
  await expect(button(192)).toBeEnabled();
  await expect(original).toHaveValue("100");
  await button(192).press("Enter");
  await expect(original).toHaveValue("192");
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(original).toHaveValue("100");
  await expect(end).toHaveValue("2.6");
});

test("Link Sync tracks a reference's tempo and phase, restores a saved pair, and unlinks live", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await dropAudio(page, [
    { name: "lead-loop.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 4 }] })) },
    { name: "linked-loop.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 7.2 }] })) },
  ]);
  const lead = page.getByRole("article", { name: "lead-loop.wav", exact: true });
  const follower = page.getByRole("article", { name: "linked-loop.wav", exact: true });
  const openTempo = async (card: Locator) => {
    const details = card.locator(".sample-tempo");
    if (!(await details.evaluate((element: HTMLDetailsElement) => element.open))) await details.locator("summary").press("Enter");
  };
  await expect(follower).toBeVisible();
  await page.getByRole("button", { name: /fit view/i }).click();
  for (const [card, bpm] of [[lead, "120"], [follower, "100"]] as const) {
    await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
    await openTempo(card);
    await fillBpm(card.getByRole("spinbutton", { name: "Original BPM" }), bpm);
    await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  }

  const ids = await Promise.all([lead, follower].map((card) => card.evaluate((el) => el.closest(".react-flow__node")!.getAttribute("data-id")!)));
  let leadOrigin = 0;
  const state = () => page.evaluate(async ({ ids: [leadId, followerId], leadOrigin }) => {
    const { getSoundThingPlayhead } = await import("/src/audio/engine.ts");
    const active = window.__soundthingTest!.inspectEngine();
    const positionLead = getSoundThingPlayhead(leadId);
    const positionFollower = getSoundThingPlayhead(followerId);
    const phase = positionLead === null || positionFollower === null ? Infinity
      : positionFollower * 100 / 60 - (positionLead - leadOrigin) * 120 / 60;
    return { rate: active.playing.find((loop) => loop.id === followerId)?.settings.playbackRate,
      error: Math.abs(phase - Math.round(phase)) };
  }, { ids, leadOrigin });
  const expectLinked = async (bpm: number) => {
    await expect(follower.getByLabel("Linked playback BPM")).toHaveText(`${bpm} BPM`);
    await expect.poll(async () => (await state()).rate).toBeCloseTo(bpm / 100, 6);
    await expect.poll(async () => (await state()).error).toBeLessThan(0.03);
  };
  const out = (await lead.getByLabel("Sync output for lead-loop.wav", { exact: true }).boundingBox())!;
  const input = (await follower.getByLabel("Sync input for linked-loop.wav", { exact: true }).boundingBox())!;
  await page.mouse.move(out.x + out.width / 2, out.y + out.height / 2);
  await page.mouse.down();
  await page.mouse.move(input.x + input.width / 2, input.y + input.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator(".react-flow__edge.sync-wire")).toHaveCount(1);
  await expect(follower.getByText("Linked to lead-loop.wav", { exact: true })).toBeVisible();
  await expectLinked(120);
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(page.locator(".react-flow__edge.sync-wire")).toHaveCount(0);
  await expect(follower.getByRole("spinbutton", { name: "Playback BPM", exact: true })).toHaveValue("100");
  await expect.poll(async () => (await state()).rate).toBeCloseTo(1, 6);
  await page.getByRole("button", { name: "Redo", exact: true }).press("Enter");
  await expectLinked(120);
  const leadBeat = lead.getByRole("button", { name: "Beat 1 marker", exact: true });
  for (let i = 0; i < 12; i++) await leadBeat.press("ArrowRight");
  leadOrigin = 0.12;
  await expect.poll(async () => Number(await leadBeat.getAttribute("data-beat-origin"))).toBeCloseTo(leadOrigin, 8);
  await expectLinked(120);
  await fillBpm(lead.getByRole("spinbutton", { name: "Playback BPM", exact: true }), "110");
  await expectLinked(110);
  await lead.getByRole("slider", { name: "Beat Offset", exact: true }).press("End");
  await expectLinked(110);
  await lead.getByRole("button", { name: "Pause", exact: true }).press("Enter");
  await expect(follower.getByText("Waiting for lead-loop.wav", { exact: true })).toBeVisible();
  await expect(follower.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect.poll(async () => (await state()).rate).toBeCloseTo(1.1, 6);
  await lead.getByRole("button", { name: "Resume", exact: true }).press("Enter");
  await expectLinked(110);

  const saved = page.waitForEvent("download");
  await projectAction(page, "Save project");
  const path = testInfo.outputPath("linked-loops.soundthing");
  await (await saved).saveAs(path);
  const reopen = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await reopen).setFiles(path);
  await expect(page.getByText(/Opened linked-loops\.soundthing/)).toBeVisible();
  await expect(page.locator(".react-flow__edge.sync-wire")).toHaveCount(1);
  await expect.poll(async () => Number(await leadBeat.getAttribute("data-beat-origin"))).toBeCloseTo(leadOrigin, 8);
  await openTempo(follower);
  await expect(follower.getByText("Waiting for lead-loop.wav", { exact: true })).toBeVisible();
  await follower.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await lead.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expectLinked(110);
  await follower.getByRole("button", { name: "Unlink", exact: true }).press("Enter");
  await expect(page.locator(".react-flow__edge.sync-wire")).toHaveCount(0);
  await expect(follower.getByRole("spinbutton", { name: "Playback BPM", exact: true })).toHaveValue("110");
  await fillBpm(lead.getByRole("spinbutton", { name: "Playback BPM", exact: true }), "115");
  await expect(follower.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect.poll(async () => (await state()).rate).toBeCloseTo(1.1, 6);

  await openTempo(lead);
  await lead.getByRole("combobox", { name: "Tempo sync", exact: true }).selectOption("repitch");
  await lead.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await follower.getByRole("button", { name: "Link Sync", exact: true }).press("Enter");
  await expectLinked(120);
  await fillBpm(page.getByRole("spinbutton", { name: "Master BPM", exact: true }), "90");
  await expectLinked(90);
  await lead.getByRole("button", { name: "Delete card", exact: true }).press("Enter");
  await expect(lead).toHaveCount(0);
  await expect(follower.getByRole("spinbutton", { name: "Playback BPM", exact: true })).toHaveValue("90");
  await expect(follower.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
});

test("several loops share a Link Sync reference and can leave independently", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const loops = [
    { name: "drums.wav", bpm: 120, seconds: 4, frequency: 440 },
    { name: "bass.wav", bpm: 100, seconds: 4.8, frequency: 220 },
    { name: "hats.wav", bpm: 80, seconds: 6, frequency: 660 },
  ];
  await dropAudio(page, loops.map(({ name, seconds, frequency }) => ({
    name, mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: frequency, seconds }] })),
  })));
  const cards = loops.map(({ name }) => page.getByRole("article", { name, exact: true }));
  const [drums, bass, hats] = cards;
  await expect(hats).toBeVisible();
  await page.getByRole("button", { name: /fit view/i }).click();

  const openTempo = async (card: Locator) => {
    const details = card.locator(".sample-tempo");
    if (!(await details.evaluate((element: HTMLDetailsElement) => element.open))) await details.locator("summary").press("Enter");
  };
  for (const [index, card] of cards.entries()) {
    await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
    await openTempo(card);
    await fillBpm(card.getByRole("spinbutton", { name: "Original BPM" }), String(loops[index].bpm));
    await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  }
  const referencePicker = (card: Locator) => card.getByRole("combobox", { name: "Beat reference", exact: true });
  const linkSync = (card: Locator) => card.getByRole("button", { name: "Link Sync", exact: true });
  await referencePicker(bass).selectOption({ label: "drums.wav · 120 BPM" });
  await linkSync(bass).press("Enter");
  await referencePicker(hats).selectOption({ label: "bass.wav · 120 BPM" });
  await expect(linkSync(hats)).toBeDisabled();
  await referencePicker(hats).selectOption({ label: "drums.wav · 120 BPM" });
  await linkSync(hats).press("Enter");
  await expect(drums.getByText("Leading 2 loops", { exact: true })).toBeVisible();

  const ids = await Promise.all(cards.map((card) => card.evaluate((node) => node.closest(".react-flow__node")!.getAttribute("data-id")!)));
  let drumOrigin = 0;
  const timingErrors = () => page.evaluate(async ({ ids, bpms, drumOrigin }) => {
    const { getSoundThingPlayhead } = await import("/src/audio/engine.ts");
    const [lead, ...followers] = ids.map(getSoundThingPlayhead);
    return followers.map((position, index) => {
      if (lead === null || position === null) return Infinity;
      const difference = position * bpms[index + 1] / 60 - (lead - drumOrigin) * bpms[0] / 60;
      return Math.abs(difference - Math.round(difference));
    });
  }, { ids, bpms: loops.map(({ bpm }) => bpm), drumOrigin });
  const expectGroup = async (bpm: number) => {
    for (const follower of [bass, hats]) await expect(follower.getByLabel("Linked playback BPM")).toHaveText(`${bpm} BPM`);
    await expect.poll(async () => Math.max(...await timingErrors())).toBeLessThan(0.035);
  };
  await expectGroup(120);
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(drums.getByText("Leading 1 loop", { exact: true })).toBeVisible();
  await expect(bass.getByLabel("Linked playback BPM")).toHaveText("120 BPM");
  await expect(hats.getByLabel("Linked playback BPM")).toHaveCount(0);
  await page.getByRole("button", { name: "Redo", exact: true }).press("Enter");
  await expectGroup(120);
  const marker = drums.getByRole("button", { name: "Beat 1 marker" });
  for (let step = 0; step < 12; step++) await marker.press("ArrowRight");
  drumOrigin = 0.12;
  await expectGroup(120);
  await fillBpm(drums.getByRole("spinbutton", { name: "Playback BPM", exact: true }), "110");
  await expectGroup(110);

  const save = page.waitForEvent("download");
  await projectAction(page, "Save project");
  const path = testInfo.outputPath("sync-group.soundthing");
  await (await save).saveAs(path);
  const reopen = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await reopen).setFiles(path);
  // Reopening three playing loops can take over the 5s default under CI load.
  await expect(page.getByText(/Opened sync-group\.soundthing/)).toBeVisible({ timeout: 15_000 });
  await openTempo(drums);
  await expect(drums.getByText("Leading 2 loops", { exact: true })).toBeVisible();
  for (const follower of [bass, hats]) {
    await openTempo(follower);
    await expect(follower.getByText("Waiting for drums.wav", { exact: true })).toBeVisible();
    await follower.getByRole("button", { name: "Play", exact: true }).press("Enter");
  }
  await drums.getByRole("button", { name: "Play", exact: true }).press("Enter");
  await expectGroup(110);

  await bass.getByRole("button", { name: "Unlink", exact: true }).press("Enter");
  await expect(drums.getByText("Leading 1 loop", { exact: true })).toBeVisible();
  await fillBpm(drums.getByRole("spinbutton", { name: "Playback BPM", exact: true }), "105");
  await expect(bass.getByRole("spinbutton", { name: "Playback BPM", exact: true })).toHaveValue("110");
  await expect(bass.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(hats.getByLabel("Linked playback BPM")).toHaveText("105 BPM");
  await expect.poll(async () => (await timingErrors())[1]).toBeLessThan(0.035);
  await referencePicker(bass).selectOption({ label: "drums.wav · 105 BPM" });
  await linkSync(bass).press("Enter");
  await expectGroup(105);
  await drums.getByRole("button", { name: "Delete card", exact: true }).press("Enter");
  for (const follower of [bass, hats]) {
    await expect(follower.getByRole("spinbutton", { name: "Playback BPM", exact: true })).toHaveValue("105");
    await expect(follower.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  }
});

test("Align Beats lines up a playing loop once and leaves its reference and BPM independent", async ({ page }) => {
  test.setTimeout(60_000); // long multi-loop flow; 30s default flakes under parallel load
  await page.goto("/");
  await dropAudio(page, [
    { name: "reference.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 8 }] })) },
    { name: "target.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 9.6 }] })) },
    { name: "other.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 660, seconds: 9 }] })) },
  ]);
  const reference = page.getByRole("article", { name: "reference.wav", exact: true });
  const target = page.getByRole("article", { name: "target.wav", exact: true });
  const other = page.getByRole("article", { name: "other.wav", exact: true });
  await expect(other).toBeVisible();
  await page.getByRole("button", { name: /fit view/i }).click();
  for (const [card, bpm] of [[reference, "120"], [target, "100"], [other, "110"]] as const) {
    await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
    await card.locator(".sample-tempo summary").press("Enter");
    await fillBpm(card.getByRole("spinbutton", { name: "Original BPM" }), bpm);
    if (card === reference) await card.getByRole("combobox", { name: "Tempo sync" }).selectOption("repitch");
    if (card === target) {
      const start = card.getByRole("slider", { name: "Start", exact: true });
      const end = card.getByRole("slider", { name: "End", exact: true });
      await start.press("PageUp");
      for (let step = 0; step < 5; step += 1) await end.press("PageDown");
      await expect(start).toHaveValue("0.1");
      await expect(end).toHaveValue("9.1");
    }
    await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  }

  const pickerOnTarget = target.getByRole("combobox", { name: "Beat reference", exact: true });
  const align = target.getByRole("button", { name: "Align Beats", exact: true });
  await pickerOnTarget.selectOption({ label: "reference.wav · 120 BPM" });
  await expect(align).toBeDisabled();
  await expect(target.getByText("Match playback BPM to use Align Beats.")).toBeVisible();
  await fillBpm(target.getByRole("spinbutton", { name: "Playback BPM", exact: true }), "120");
  await expect(align).toBeEnabled();

  const ids = await Promise.all([reference, target, other].map((card) => card.evaluate((el) => el.closest(".react-flow__node")!.getAttribute("data-id")!)));
  const marker = target.getByRole("button", { name: "Beat 1 marker", exact: true });
  for (let i = 0; i < 15; i++) await marker.press("ArrowRight");
  await expect.poll(async () => Number(await marker.getAttribute("data-beat-origin"))).toBeCloseTo(0.25, 8);
  const read = () => page.evaluate(async ([referenceId, targetId, otherId]) => {
    const { getSoundThingPlayhead } = await import("/src/audio/engine.ts");
    const hooks = window.__soundthingTest!;
    return { now: hooks.context.immediate(), reference: getSoundThingPlayhead(referenceId), target: getSoundThingPlayhead(targetId),
      other: getSoundThingPlayhead(otherId), rates: hooks.inspectEngine().playing.map(({ settings }) => settings.playbackRate) };
  }, ids);
  const wrap = (beats: number) => beats - Math.round(beats);
  const phase = ({ target, reference }: Awaited<ReturnType<typeof read>>) => {
    if (target === null || reference === null) return Infinity;
    return wrap((target - 0.25) * 100 / 60 - reference * 120 / 60);
  };
  const offsetKnob = target.getByRole("slider", { name: "Beat Offset", exact: true });
  await expect.poll(async () => (await read()).target ?? 0).toBeGreaterThan(0.45);
  if (Math.abs(phase(await read())) < 0.15) await offsetKnob.press("End");
  const before = await read();
  const oldOffset = await offsetKnob.inputValue();
  expect(Math.abs(phase(before))).toBeGreaterThan(0.12);
  await align.press("Enter");
  await expect.poll(async () => Math.abs(phase(await read()))).toBeLessThan(0.03);
  const after = await read();
  expect(after.rates).toEqual(before.rates);
  const elapsed = after.now - before.now;
  expect(Math.abs(wrap((after.reference! - before.reference! - elapsed) / 8))).toBeLessThan(0.01);
  expect(Math.abs(wrap((after.other! - before.other! - elapsed) / 9))).toBeLessThan(0.01);

  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(offsetKnob).toHaveValue(oldOffset);
  await expect.poll(async () => Math.abs(wrap(phase(await read()) - phase(before)))).toBeLessThan(0.03);
  await align.press("Enter");
  await expect.poll(async () => Math.abs(phase(await read()))).toBeLessThan(0.03);
  const alignedOffset = await offsetKnob.inputValue();
  await reference.getByRole("slider", { name: "Beat Offset", exact: true }).press("End");
  await expect.poll(async () => Math.abs(phase(await read()))).toBeGreaterThan(0.42);
  await expect(offsetKnob).toHaveValue(alignedOffset);
  await expect(target.getByRole("spinbutton", { name: "Playback BPM", exact: true })).toHaveValue("120");
  await expect(target.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await reference.getByRole("button", { name: "Stop", exact: true }).press("Enter");
  await expect(align).toBeDisabled();
  await expect(pickerOnTarget).toHaveValue("");
});

test("Beat Offset nudges one playing loop, supports Ctrl-drag and saves with the card", async ({ page }, testInfo) => {
  await page.goto("/");
  await dropAudio(page, ["reference", "nudge"].map((name, index) => ({
    name: `${name}.wav`, mimeType: "audio/wav",
    buffer: Buffer.from(makeToneWav({ segments: [{ freq: (index + 1) * 220, seconds: 12 }] })),
  })));
  const reference = page.getByRole("article", { name: "reference.wav", exact: true });
  const nudge = page.getByRole("article", { name: "nudge.wav", exact: true });
  await expect(nudge).toBeVisible();
  await page.getByRole("button", { name: /fit view/i }).click();
  for (const card of [reference, nudge]) {
    await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
    await card.locator(".sample-tempo summary").press("Enter");
    await fillBpm(card.getByRole("spinbutton", { name: "Original BPM" }), "120");
    await card.locator(".sample-tempo summary").press("Enter");
    await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  }

  const knob = nudge.getByRole("slider", { name: "Beat Offset", exact: true });
  // The overdub controls increase both card heights when playback starts.
  await page.getByRole("button", { name: /fit view/i }).click();
  await expect(knob).toBeInViewport({ ratio: 0.95 });
  const nudgeId = await nudge.evaluate((node) => node.closest(".react-flow__node")!.getAttribute("data-id"));
  const reading = () => page.evaluate((id) => {
    const { playing, paused } = window.__soundthingTest!.inspectEngine();
    return { shifted: playing.find((player) => player.id === id), reference: playing.find((player) => player.id !== id),
      paused: paused.find((player) => player.id === id)?.position };
  }, nudgeId);
  const turn = async (fine = false) => {
    await knob.hover();
    const box = (await knob.boundingBox())!;
    if (fine) await page.keyboard.down("Control");
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - box.height / 4, { steps: 6 });
    await page.mouse.up();
    if (fine) await page.keyboard.up("Control");
    return Number(await knob.inputValue());
  };

  await expect.poll(async () => (await reading()).shifted?.position ?? 0).toBeGreaterThan(0.5);
  const before = await reading();
  const normal = await turn();
  expect(normal).toBeGreaterThan(0.15);
  await expect.poll(async () => {
    const after = await reading();
    const difference = after.shifted!.position - before.shifted!.position - (after.reference!.position - before.reference!.position);
    return Math.abs(difference + normal / 2);
  }).toBeLessThan(0.025);
  expect((await reading()).shifted?.settings.playbackRate).toBe(1);
  await expect(reference.getByRole("slider", { name: "Beat Offset" })).toHaveValue("0");

  await knob.dblclick();
  await expect(knob).toHaveValue("0");
  const fine = await turn(true);
  expect(fine).toBeGreaterThan(0);
  expect(fine).toBeCloseTo(normal / 10, 2);
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(knob).toHaveValue("0");
  await expect(nudge.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await knob.press("End");
  await expect(knob).toHaveValue("0.5");
  await nudge.getByRole("button", { name: "Pause", exact: true }).press("Enter");
  const paused = (await reading()).paused!;
  await knob.press("0");
  expect((await reading()).paused!).toBeCloseTo(paused + 0.25, 3);
  await knob.press("Home");
  await expect(knob).toHaveValue("-0.5");

  const saved = page.waitForEvent("download");
  await projectAction(page, "Save project");
  const archive = testInfo.outputPath("beat-offset.soundthing");
  await (await saved).saveAs(archive);
  const reopen = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await reopen).setFiles(archive);
  await expect(page.getByText(/Opened beat-offset\.soundthing/)).toBeVisible();
  await expect(knob).toHaveValue("-0.5");
  await expect(reference.getByRole("slider", { name: "Beat Offset" })).toHaveValue("0");
  await nudge.getByRole("button", { name: "Play", exact: true }).press("Enter");
  expect((await reading()).shifted!.position).toBeGreaterThanOrEqual(0.25);
});

test("playback BPM changes one running loop and survives portable reopen", async ({ page }, testInfo) => {
  await page.goto("/");
  await dropAudio(page, [
    { name: "drums.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 5 }] })) },
    { name: "bass.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 220, seconds: 6 }] })) },
  ]);
  const drums = page.getByRole("article", { name: "drums.wav", exact: true });
  const bass = page.getByRole("article", { name: "bass.wav", exact: true });
  await expect(bass).toBeVisible();
  await page.getByRole("button", { name: /fit view/i }).click();
  for (const [card, bpm] of [[drums, "120"], [bass, "100"]] as const) {
    await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
    await card.locator(".sample-tempo summary").press("Enter");
    await fillBpm(card.getByRole("spinbutton", { name: "Original BPM" }), bpm);
    await card.locator(".sample-tempo summary").press("Enter");
    await card.getByRole("button", { name: "Play", exact: true }).press("Enter");
  }

  const bpm = bass.getByRole("spinbutton", { name: "Playback BPM", exact: true });
  await expect(bpm).toHaveValue("100");
  await expect(bass.getByRole("slider", { name: "Rate", exact: true })).toHaveCount(0);
  const bassId = await bass.evaluate((node) => node.closest(".react-flow__node")!.getAttribute("data-id"));
  const engine = () => page.evaluate((id) => {
    const playing = window.__soundthingTest!.inspectEngine().playing;
    return { bass: playing.find((player) => player.id === id), drums: playing.find((player) => player.id !== id) };
  }, bassId);
  await expect.poll(async () => (await engine()).bass?.position ?? 0).toBeGreaterThan(0.5);
  const before = await engine();
  await fillBpm(bpm, "120.25");
  await expect(bpm).toHaveValue("120.25");
  await expect.poll(async () => (await engine()).bass?.settings.playbackRate).toBeCloseTo(1.2025, 6);
  const after = await engine();
  expect(after.bass!.position).toBeGreaterThanOrEqual(before.bass!.position);
  expect(after.drums!.position).toBeGreaterThanOrEqual(before.drums!.position);
  expect(after.drums!.settings.playbackRate).toBe(1);
  await expect(drums.getByRole("spinbutton", { name: "Playback BPM" })).toHaveValue("120");
  await expect(bass.locator('input[aria-label="Original BPM"]')).toHaveValue("100");
  await bass.getByRole("slider", { name: "BPM", exact: true }).press("ArrowRight");
  await expect(bpm).toHaveValue("121.25");
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await expect(bpm).toHaveValue("120.25");

  const saved = page.waitForEvent("download");
  await projectAction(page, "Save project");
  const archive = testInfo.outputPath("playback-tempo.soundthing");
  await (await saved).saveAs(archive);
  const reopen = page.waitForEvent("filechooser");
  await projectAction(page, "Open project");
  await (await reopen).setFiles(archive);
  await expect(page.getByText(/Opened playback-tempo\.soundthing/)).toBeVisible();
  await expect(bpm).toHaveValue("120.25");
  await expect(bass.locator('input[aria-label="Original BPM"]')).toHaveValue("100");
});

test("loop controls follow master BPM and preserve the original tempo on reload and portable reopen", async ({ page }, testInfo) => {
  await page.goto("/");
  await dropAudio(page, { name: "tone-loop.wav", mimeType: "audio/wav", buffer: Buffer.from(makeToneWav({ segments: [{ freq: 440, seconds: 2 }] })) });
  const card = page.locator(".sound-thing");
  await card.getByRole("combobox", { name: "Mode" }).selectOption("loop");
  await card.locator(".sample-tempo summary").click();
  await fillBpm(card.getByRole("spinbutton", { name: "Original BPM" }), "120");
  await card.getByRole("combobox", { name: "Tempo sync" }).selectOption("repitch");
  await expect(card.getByRole("spinbutton", { name: "Playback BPM", exact: true })).toHaveCount(0);
  await card.getByRole("combobox", { name: "Quantized start" }).selectOption("beat");
  const master = page.getByRole("spinbutton", { name: "Master BPM" });
  await fillBpm(master, "90");
  await expect(card.locator('input[aria-label="Original BPM"]')).toHaveValue("120");
  await expect(card.locator(".sample-tempo summary").getByText("90 BPM", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().synced[0]?.rate)).toBe(0.75);
  async function checkTone(pitch: number) {
    await expect.poll(() => page.evaluate((pitch) => {
      const hook = window.__soundthingTest!;
      return hook.rms() > 0.02 && Math.abs(hook.dominantFrequency() - pitch) < 10;
    }, pitch)).toBe(true);
  }
  await checkTone(330);
  const startTime = await page.evaluate(() => window.__soundthingTest!.inspectEngine().synced[0].startedAt);
  await fillBpm(master, "150");
  await checkTone(550);
  await expect(card.locator('input[aria-label="Original BPM"]')).toHaveValue("120");
  await expect(card.locator(".sample-tempo summary").getByText("150 BPM", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__soundthingTest!.inspectEngine().synced[0].startedAt)).toBe(startTime);

  const beatOffset = card.getByRole("slider", { name: "Beat Offset", exact: true });
  const readPhase = () => page.evaluate(async () => {
    const { getSoundThingPlayhead } = await import("/src/audio/engine.ts");
    const hooks = window.__soundthingTest!;
    const voice = hooks.inspectEngine().synced[0];
    return { now: hooks.context.immediate(), position: getSoundThingPlayhead(voice.id), rate: voice.rate };
  });
  const before = await readPhase();
  const marker = card.getByRole("button", { name: "Beat 1 marker", exact: true });
  const waveform = card.getByRole("group", { name: /^Sample playback region/ });
  const flag = (await marker.boundingBox())!;
  const wave = (await waveform.boundingBox())!;
  const x = flag.x + flag.width / 2;
  const y = flag.y + flag.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + wave.width / 8, y, { steps: 5 });
  await page.mouse.up();
  const origin = Number(await marker.getAttribute("data-beat-origin"));
  expect(origin).toBeCloseTo(0.25, 2);
  await expect(card.getByRole("slider", { name: "Start", exact: true })).toHaveValue("0");
  await expect(card.getByRole("slider", { name: "End", exact: true })).toHaveValue("2");
  await expect.poll(async () => {
    const after = await readPhase();
    if (after.position === null || before.position === null) return Infinity;
    const error = after.position - before.position - (after.now - before.now) * before.rate - origin;
    return Math.abs(error - 2 * Math.round(error / 2));
  }).toBeLessThan(0.025);
  await marker.dblclick();
  await expect(marker).toHaveAttribute("data-beat-origin", "0");
  const beforeOffset = await readPhase();
  await beatOffset.press("End");
  await expect(beatOffset).toHaveValue("0.5");
  await expect.poll(async () => {
    const after = await readPhase();
    if (after.position === null || beforeOffset.position === null) return Infinity;
    const error = after.position - beforeOffset.position - (after.now - beforeOffset.now) * beforeOffset.rate + 0.25;
    return Math.abs(error - 2 * Math.round(error / 2));
  }).toBeLessThan(0.025);
  await checkTone(550);
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__soundthingTest!.inspectEngine().synced.length)).toBe(0);

  const saved = page.waitForEvent("download");
  await projectAction(page, "Save project");
  const path = testInfo.outputPath("tempo.soundthing");
  await (await saved).saveAs(path);
  await page.reload();
  await expect(master).toHaveValue("150");
  await expect(card.locator('input[aria-label="Original BPM"]')).toHaveValue("120");
  const fresh = await page.context().newPage();
  await fresh.goto(page.url());
  const archive = fresh.waitForEvent("filechooser");
  await projectAction(fresh, "Open project");
  await (await archive).setFiles(path);
  await expect(fresh.getByText(/Opened tempo\.soundthing/)).toBeVisible();
  await expect(fresh.getByRole("spinbutton", { name: "Master BPM" })).toHaveValue("150");
  const imported = fresh.locator(".sound-thing");
  await expect(imported.getByRole("slider", { name: "Beat Offset", exact: true })).toHaveValue("0.5");
  await imported.locator(".sample-tempo summary").click();
  await expect(imported.getByRole("combobox", { name: "Quantized start" })).toHaveValue("beat");
});

test("changing a free-running loop's speed keeps audio through the transition", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sound", exact: true }).click();
  const wav = makeToneWav({ segments: [{ freq: 440, seconds: 4 }] });
  const transition = await page.evaluate(async (bytes) => {
    const { disposeAudioEngine, normalizePlaybackSettings, playSoundThing, registerAudioSource, updateSoundThingSettings } =
      await import("/src/audio/engine.ts");
    const { startLoopCapture } = await import("/src/audio/loopCapture.ts");
    const context = window.__soundthingTest!.context.rawContext as AudioContext;
    const audio = new Blob([Uint8Array.from(atob(bytes), (character) => character.charCodeAt(0))], { type: "audio/wav" });
    const controller = new AbortController();
    const { duration } = await registerAudioSource("free-loop-audio", audio);
    await playSoundThing("free-loop", "free-loop-audio", normalizePlaybackSettings({ loop: true, volumeDb: 0 }, duration));
    try {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const started = Promise.withResolvers<() => number>();
      const capture = await startLoopCapture({ source: "master", bars: 0 }, controller.signal,
        ({ elapsed }) => started.resolve(elapsed));
      const elapsed = await started.promise;
      await new Promise((resolve) => setTimeout(resolve, 400));
      const changedAt = elapsed();
      updateSoundThingSettings("free-loop", { playbackRate: 1.2 });
      await new Promise((resolve) => setTimeout(resolve, 550));
      capture.stop();
      const take = await capture.take;
      if (!("blob" in take)) throw new Error("Expected a recording of the mix");
      const recorded = await context.decodeAudioData(await take.blob.arrayBuffer());
      const sampleRate = recorded.sampleRate;
      const samples = recorded.getChannelData(0);
      const start = Math.floor((changedAt - 0.02) * sampleRate);
      const end = Math.ceil((changedAt + 0.1) * sampleRate);
      let quiet = 0;
      let longest = 0;
      for (const sample of samples.subarray(start, end)) {
        quiet = Math.abs(sample) < 0.01 ? quiet + 1 : 0;
        longest = Math.max(longest, quiet);
      }
      const measureHz = (from: number, to: number) => {
        let crossings = 0;
        for (let index = Math.ceil(from * sampleRate); index < Math.floor(to * sampleRate); index += 1) {
          if (samples[index - 1] < 0 && samples[index] >= 0) crossings += 1;
        }
        return crossings / (to - from);
      };
      return { changedAt, quietMs: longest * 1000 / sampleRate, before: measureHz(changedAt - 0.3, changedAt - 0.1),
        after: measureHz(changedAt + 0.2, changedAt + 0.4) };
    } finally {
      controller.abort();
      disposeAudioEngine();
    }
  }, Buffer.from(wav).toString("base64"));
  expect(transition.changedAt).toBeGreaterThan(0.3);
  expect(transition.quietMs).toBeLessThan(5);
  expect(Math.abs(transition.before - 440)).toBeLessThan(5);
  expect(Math.abs(transition.after - 528)).toBeLessThan(5);
});

test("two 120 BPM loops with seam crossfades stay aligned at 90 BPM over eight bars", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const { TempoClock } = await import("/src/audio/tempo.ts");
    const { SyncedLoop } = await import("/src/audio/syncedLoop.ts");
    const sampleRate = 24_000;
    const context = new OfflineAudioContext(2, 24 * sampleRate, sampleRate);
    const audio = context.createBuffer(1, 2 * sampleRate, sampleRate);
    const signal = audio.getChannelData(0);
    for (let beat = 0; beat < 4; beat += 1) {
      const gain = beat === 0 ? 0.85 : 0.4;
      for (let frame = 0; frame < 240; frame += 1) {
        signal[beat * sampleRate / 2 + frame] = gain * Math.sin(Math.PI * frame / 240);
      }
    }
    const output = context.createChannelMerger(2);
    output.connect(context.destination);
    const clock = new TempoClock(90);
    const region = { sampleStart: 0, sampleEnd: 2, volumeDb: 0, loopCrossfadeMs: 5 };
    const first = new SyncedLoop(context, audio, { ...region }, { originalBpm: 120, sync: "repitch", quantize: "bar" }, clock, 0.125);
    const second = new SyncedLoop(context, audio, { ...region }, { originalBpm: 120, sync: "repitch", quantize: "beat" }, clock, 0.52);
    first.output.connect(output, 0, 0);
    second.output.connect(output, 0, 1);
    const rendered = await context.startRendering();
    const left = rendered.getChannelData(0);
    const right = rendered.getChannelData(1);
    const beats = [];
    for (let beat = 1; beat <= 32; beat += 1) {
      const time = first.startedAt + beat * 60 / 90;
      const from = Math.round((time - 0.015) * sampleRate);
      const to = Math.round((time + 0.025) * sampleRate);
      const find = (samples: Float32Array) => samples.subarray(from, to).findIndex((value) => value > 0.08);
      // A seam crossfade can expose the leading edge of the downbeat early.
      // The pulse peak sits beyond the blend and is the same timing reference on every beat.
      const peak = (samples: Float32Array) => {
        let frame = from;
        for (let i = from + 1; i < to; i++) if (samples[i] > samples[frame]) frame = i;
        return frame - from;
      };
      beats.push({ left: find(left), right: find(right), leftPeak: peak(left), rightPeak: peak(right) });
    }
    const aroundEntry = right.subarray(Math.round(second.startedAt * sampleRate), Math.round((second.startedAt + 0.025) * sampleRate));
    return { rate: first.playbackRate, startBeat: second.startBeat, entryPeak: Math.max(...aroundEntry), beats };
  });
  expect(result.rate).toBe(0.75);
  expect(result.startBeat).toBe(1);
  expect(result.entryPeak).toBeCloseTo(0.4, 2);
  for (const hit of result.beats) {
    expect(hit.left).toBeGreaterThan(0);
    expect(hit.right).toBeGreaterThan(0);
    expect(Math.abs(hit.left - hit.right)).toBeLessThan(24 * 3);
    const expectedPeak = 360 + 120 / result.rate;
    expect(Math.abs(hit.leftPeak - expectedPeak)).toBeLessThan(24 * 3);
    expect(Math.abs(hit.rightPeak - expectedPeak)).toBeLessThan(24 * 3);
  }
});

test("a live tempo change keeps a sustained loop playing through the transition", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const { TempoClock } = await import("/src/audio/tempo.ts");
    const { SyncedLoop } = await import("/src/audio/syncedLoop.ts");
    const sampleRate = 24_000;
    const context = new OfflineAudioContext(1, sampleRate * 2, sampleRate);
    const audio = context.createBuffer(1, sampleRate * 2, sampleRate);
    const samples = audio.getChannelData(0);
    for (let i = 0; i < samples.length; i += 1) samples[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / sampleRate);
    const clock = new TempoClock(90);
    const loop = new SyncedLoop(context, audio, { sampleStart: 0, sampleEnd: 2, volumeDb: 0 },
      { originalBpm: 120, sync: "repitch", quantize: "none" }, clock, 0.1);
    loop.output.connect(context.destination);
    const transition = context.suspend(0.8);
    const done = context.startRendering();
    await transition;
    const when = context.currentTime;
    const position = loop.getPosition();
    clock.change(150, when);
    loop.updateRate(when);
    const positionChange = loop.getPosition() - position;
    await context.resume();
    const output = (await done).getChannelData(0);
    let longest = 0;
    let quiet = 0;
    for (const sample of output.subarray(Math.floor((when - 0.03) * sampleRate), Math.ceil((when + 0.03) * sampleRate))) {
      quiet = Math.abs(sample) < 0.01 ? quiet + 1 : 0;
      longest = Math.max(longest, quiet);
    }
    return { positionChange, quietMs: longest / sampleRate * 1000 };
  });
  expect(result.positionChange).toBeCloseTo(0, 6);
  expect(result.quietMs).toBeLessThan(5);
});
