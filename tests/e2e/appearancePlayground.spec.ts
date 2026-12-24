import { expect, test } from "@playwright/test";
test("appearance playground is separate from the audio workspace",async({page})=>{
  test.setTimeout(60_000);
  await page.goto("/");
  const entry=page.getByRole("link",{name:"Appearance playground"});
  await expect(entry).toHaveAttribute("href","?playground=1");
  await expect(entry).toHaveAttribute("target","_blank");
  const popupPromise=page.waitForEvent("popup");
  await entry.click();
  const preview=await popupPromise;
  await expect(preview.getByRole("complementary",{name:"Appearance controls"})).toBeVisible({timeout:15_000});
  await expect(preview.locator(".app-shell")).toHaveCount(0);
  const filter=preview.getByRole("article",{name:"Filter",exact:true});
  await expect(filter).toBeAttached();
  await preview.getByRole("tab",{name:"UI",exact:true}).click();
  const width=preview.getByRole("slider",{name:"Card width",exact:true});
  await width.fill("500");
  await expect(filter).toHaveCSS("width","500px");
  await preview.getByRole("tab",{name:"Theme",exact:true}).click();
  await preview.getByRole("button",{name:"Midnight",exact:true}).click();
  await expect(filter).toHaveCSS("color","rgb(233, 239, 249)");
  await preview.getByRole("button",{name:"Arrange",exact:true}).click();
  // Arrange fits every card, which lands in overview-tile zoom; zoom back
  // in past the hysteresis band so full-card controls return.
  await expect(preview.locator(".card-overview").first()).toBeVisible();
  for(let i=0;i<10;i++) await preview.getByRole("button",{name:"Zoom In"}).click();
  await expect(preview.locator(".card-overview")).toHaveCount(0);
  await filter.getByRole("combobox",{name:"Filter type"}).selectOption("highpass");
  await preview.reload();
  await preview.getByRole("tab",{name:"UI",exact:true}).click();
  await expect(preview.getByRole("slider",{name:"Card width",exact:true})).toHaveValue("500");
  await preview.getByRole("button",{name:"Reset appearance",exact:true}).click();
  await expect(preview.getByRole("slider",{name:"Card width",exact:true})).toHaveValue("560");
  await expect(page.getByRole("link",{name:"Appearance playground"})).toBeVisible();
  await expect(page.locator(".appearance-playground")).toHaveCount(0);
  await preview.close();
});


test("playground colors and filter geometry update actual previews and persist", async ({page}) => {
  test.setTimeout(120_000);
  await page.goto("/?playground=1");
  const sample = page.getByRole("article", {name:"Sound", exact:true});
  const filter = page.getByRole("article", {name:"Filter", exact:true});
  const color = (name:string) => page.getByLabel(name, {exact:true});
  await expect(sample.locator(".waveform-samples")).toBeAttached();
  await color("Waveform color").fill("#336699");
  await expect.poll(() => sample.locator(".waveform-samples").evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")!.getImageData(0,0,canvas.width,canvas.height).data;
    for(let i=0;i<pixels.length;i+=4) {
      if(pixels[i]===51 && pixels[i+1]===102 && pixels[i+2]===153 && pixels[i+3]>0) return true;
    }
    return false;
  })).toBe(true);
  await color("Fader color").fill("#11aa77");
  await expect(sample.locator(".waveform-fade-line").first()).toHaveCSS("stroke","rgb(17, 170, 119)");
  await color("Slider active fill").fill("#aa33ee");
  await color("Slider track").fill("#222244");
  await color("Slider handle").fill("#ffaa33");
  const automation = page.getByRole("article",{name:"Automation",exact:true});
  const step = automation.getByRole("slider",{name:"Step 1",exact:true});
  await expect(step).toHaveCSS("background-image", /(rgb\(170, 51, 238\)|color\(srgb 0\.666667 0\.2 0\.933333)/);
  // Read the var off the slider itself: Firefox has no ::-webkit-slider-thumb.
  await expect.poll(() => step.evaluate(el=>getComputedStyle(el).getPropertyValue("--pg-sliderHandle").trim())).toBe("#ffaa33");
  for (const [name, selector, value, rgb] of [
    ["Audio wire",".audio-wire","#ff3344","rgb(255, 51, 68)"],
    ["Modulation wire",".modulation-wire","#33aaee","rgb(51, 170, 238)"],
    ["Sync wire",".sync-wire","#aabbcc","rgb(170, 187, 204)"],
    ["Sidechain wire",".control-wire","#ff8800","rgb(255, 136, 0)"],
  ]) {
    await color(name).fill(value);
    await expect(page.locator(selector+" .react-flow__edge-path").first()).toHaveCSS("stroke",rgb);
  }
  await color("Selected card color").fill("#ee44aa");
  await filter.locator(".sound-thing-heading").click();
  await expect(filter).toHaveCSS("outline-color","rgb(238, 68, 170)");
  await page.getByRole("tab",{name:"UI",exact:true}).click();
  await page.getByRole("slider",{name:"Filter graph height",exact:true}).fill("160");
  await page.getByRole("slider",{name:"Filter graph width",exact:true}).fill("80");
  await page.getByRole("slider",{name:"Filter graph padding",exact:true}).fill("10");
  const graph = filter.getByRole("img",{name:"Filter frequency response"});
  await expect(graph).toHaveCSS("height","160px");
  await expect(graph).toHaveCSS("padding-left","10px");
  await expect.poll(() => graph.evaluate(el=>el.getBoundingClientRect().width < el.closest("article")!.getBoundingClientRect().width)).toBe(true);
  await page.reload();
  // Tab choice persists across reload (UI was active).
  await expect(page.getByRole("tab",{name:"UI",exact:true})).toHaveAttribute("aria-selected","true");
  await expect(page.getByRole("slider",{name:"Filter graph height",exact:true})).toHaveValue("160");
  await page.getByRole("tab",{name:"Theme",exact:true}).click();
  await expect(color("Waveform color")).toHaveValue("#336699");
  await expect(color("Selected card color")).toHaveValue("#ee44aa");
  await page.getByRole("tab",{name:"UI",exact:true}).click();
  const downloadPromise=page.waitForEvent("download");
  await page.getByRole("button",{name:"Export design",exact:true}).click();
  const download=await downloadPromise;
  expect(download.suggestedFilename()).toBe("soundthing-appearance.json");
  const stream=await download.createReadStream();
  const chunks:Buffer[]=[];
  for await(const chunk of stream) chunks.push(Buffer.from(chunk));
  const exported=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  expect(exported.appearance.waveformColor).toBe("#336699");
  expect(exported.appearance.filterGraphHeight).toBe(160);
  await page.getByRole("button",{name:"Reset appearance",exact:true}).click();
  await expect(page.getByRole("slider",{name:"Filter graph height",exact:true})).toHaveValue("112");
  await page.getByRole("tab",{name:"Theme",exact:true}).click();
  await expect(color("Waveform color")).toHaveValue("#dfa982");
});

test("adding a preview card does not move existing nodes", async ({page})=>{
  await page.goto("/?playground=1");
  const nodes=page.locator(".playground-canvas .react-flow__node");
  await expect(nodes).toHaveCount(47);
  await page.getByRole("button",{name:"Arrange",exact:true}).click();
  const positions = () => nodes.evaluateAll(elements=>Object.fromEntries(elements.map(el=>[el.getAttribute("data-id"),(el as HTMLElement).style.transform])));
  const before=await positions();
  await page.getByRole("button",{name:"Add card",exact:true}).click();
  await expect(nodes).toHaveCount(48);
  const after=await positions();
  for(const [id,position] of Object.entries(before)) expect(after[id]).toBe(position);
});


test("playground cards never overlap at defaults or slider extremes", async ({page})=>{
  test.setTimeout(60_000);
  await page.goto("/?playground=1");
  await page.getByRole("button",{name:"Reset appearance",exact:true}).click();
  const nodes=page.locator(".playground-canvas .react-flow__node");
  await expect(nodes).toHaveCount(47);
  const overlaps=()=>nodes.evaluateAll(elements=>{
    const boxes=elements.map(el=>{
      // Firefox omits the y component when it is 0: translate(600px).
      const match=/translate\(([-\d.]+)px(?:,\s*([-\d.]+)px)?\)/.exec((el as HTMLElement).style.transform)!;
      const card=el.querySelector(".sound-thing") as HTMLElement;
      return {id:el.getAttribute("data-id"),x:+match[1],y:+(match[2]??0),w:card.offsetWidth,h:card.offsetHeight};
    });
    const found:string[]=[];
    for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
      const a=boxes[i],b=boxes[j];
      if(Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>1
        && Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>1)found.push(`${a.id} x ${b.id}`);
    }
    return found;
  });
  // Defaults: reset layout, Arrange, and Reset cards all keep cards apart
  // (the rack is wider than a uniform column, blank/sound cards wider too).
  await expect.poll(overlaps).toEqual([]);
  await page.getByRole("button",{name:"Arrange",exact:true}).click();
  await expect.poll(overlaps).toEqual([]);
  await page.getByRole("button",{name:"Reset cards",exact:true}).click();
  await expect.poll(overlaps).toEqual([]);
  // Slider extremes grow cards into each other; separation must repair the
  // overlap live, without pressing Arrange.
  await page.getByRole("tab",{name:"UI",exact:true}).click();
  for(const [name,value] of [["Card width","640"],["Drum pad width","140"],["Drum pad height","96"],
    ["Waveform height","220"],["Minimum card height","560"],["Card padding","28"],
    ["Label size","16"],["Knob diameter","60"],["Grid spacing","42"],["Card spacing","12"]]){
    await page.getByRole("slider",{name,exact:true}).fill(value);
  }
  await expect.poll(overlaps,{timeout:10_000}).toEqual([]);
  // Arrange with fewer columns puts the wide rack mid-row; per-column
  // widths must still keep its neighbour clear.
  await page.getByRole("slider",{name:"Arrange columns",exact:true}).fill("3");
  await page.getByRole("button",{name:"Arrange",exact:true}).click();
  await expect.poll(overlaps,{timeout:10_000}).toEqual([]);
});


test("accepted card appearance is the live and playground default", async ({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Sound",exact:true}).click();
  const card=page.locator(".canvas-wrap .sound-thing").first();
  await expect(card).toHaveCSS("width","684px"); // blank card: 1.2 x 570px design width
  await expect(card).toHaveCSS("min-height","100px");
  await expect(card).toHaveCSS("padding-top","18px");
  await expect(card).toHaveCSS("border-top-left-radius","0px");
  await page.getByLabel("Add effects or modulation",{exact:true}).selectOption("Filter");
  const filter=page.getByRole("article",{name:"Filter 1",exact:true});
  await expect(filter).toHaveCSS("width","570px");
  await expect(filter.locator(".card-knob-body").first()).toHaveCSS("width","34px");
  await expect(filter.locator(".card-knob").first()).toHaveCSS("font-size","13px");
  // Smart grid: Filter has 3 knobs, so 3 balanced columns (not the max of 6).
  await expect.poll(()=>filter.locator(".effect-knobs:not(.effect-gain)").evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(3);
  await expect(filter.getByRole("img",{name:"Filter frequency response"})).toHaveCSS("padding-left","0px");
  await expect(filter.getByRole("img",{name:"Filter frequency response"})).toHaveCSS("margin-top","0px");

  await page.goto("/?playground=1");
  await page.getByRole("button",{name:"Reset appearance",exact:true}).click();
  await page.getByRole("tab",{name:"UI",exact:true}).click();
  for(const [name,value] of [["Card width","570"],["Minimum card height","100"],["Card padding","18"],["Corner radius","0"],["Knob diameter","34"],["Button height","28"],["Waveform height","120"],["Filter graph padding","0"],["Filter graph top spacing","0"],["Label size","13"],["Card spacing","20"],["Arrange columns","5"],["Max effect knobs per row","6"],["Drum pad height","75"],["Drum pad width","75"],["Drum pad gap","0"],["Shadow strength","35"],["Grid spacing","120"]]){
    await expect(page.getByRole("slider",{name,exact:true})).toHaveValue(value);
  }
  const sample=page.getByRole("article",{name:"Sound",exact:true});
  await expect(sample).toHaveCSS("width","780px"); // merged sound card: 570 + 1.75x120 grid pitch wide layout, like the workspace
  await expect(sample.locator(".waveform-editor").first()).toHaveCSS("height","120px");
  const rack=page.locator(".playground-canvas .react-flow__node[data-id=preview-rack]");
  await expect(rack.locator(".drum-pads")).toHaveCSS("gap","0px");
  await expect(rack.locator(".drum-pads button").first()).toHaveCSS("height","75px");
  // Pad height is a real height, not a min-height under 1fr rows stretched
  // to the side panel: 28px must visibly shrink pads below the old ~75px floor.
  const padHeight=page.getByRole("slider",{name:"Drum pad height",exact:true});
  const measuredPadHeight=()=>rack.locator(".drum-pads button").first().evaluate(el=>(el as HTMLElement).offsetHeight);
  await padHeight.fill("28");
  await expect.poll(measuredPadHeight).toBe(28);
  await padHeight.fill("75");
  await expect.poll(measuredPadHeight).toBe(75);
  // Pad width is a real width too; wide pads grow the rack instead of
  // overlapping the side panel.
  const padWidth=page.getByRole("slider",{name:"Drum pad width",exact:true});
  const measuredPadWidth=()=>rack.locator(".drum-pads button").first().evaluate(el=>(el as HTMLElement).offsetWidth);
  await expect.poll(measuredPadWidth).toBe(75);
  await padWidth.fill("64");
  await expect.poll(measuredPadWidth).toBe(64);
  await padWidth.fill("120");
  await expect.poll(measuredPadWidth).toBe(120);
  const padRight=(await rack.locator(".drum-pads").boundingBox())!;
  const sideLeft=(await rack.locator(".rack-side").boundingBox())!;
  expect(padRight.x+padRight.width).toBeLessThanOrEqual(sideLeft.x+1);
  expect(sideLeft.x-(padRight.x+padRight.width)).toBeLessThan(24); // no blank gap: rack follows pad width
  await padWidth.fill("75");
  await expect.poll(measuredPadWidth).toBe(75);
  // Left panel a little wider than the old 250px.
  await expect(page.locator(".playground-sidebar")).toHaveCSS("width","290px");
  // Max effect knobs per row goes up to 10 in the playground; it caps the
  // smart balanced grid (Filter's 3 knobs stay 3 across at max 10, wrap at 2).
  const knobColumns=page.getByRole("slider",{name:"Max effect knobs per row",exact:true});
  await expect(knobColumns).toHaveAttribute("max","10");
  const playgroundFilter=page.getByRole("article",{name:"Filter",exact:true});
  const filterColumns=()=>playgroundFilter.locator(".effect-knobs").first().evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length);
  await knobColumns.fill("10");
  await expect.poll(filterColumns).toBe(3);
  await knobColumns.fill("2");
  await expect.poll(filterColumns).toBe(2);
  await expect(page.locator(".appearance-playground")).toHaveAttribute("data-stacked","true");
});


test("individual playground settings reset to the current workspace baseline",async({page})=>{
  await page.goto("/?playground=1");
  await page.getByRole("tab",{name:"UI",exact:true}).click();
  const width=page.getByRole("slider",{name:"Card width",exact:true});
  await width.fill("600");
  await page.getByRole("tab",{name:"Theme",exact:true}).click();
  const background=page.getByLabel("Waveform background",{exact:true});
  await background.fill("#123456");
  const waveform=page.getByRole("article",{name:"Sound",exact:true}).locator(".waveform-editor").first();
  await expect(waveform).toHaveCSS("background-color","rgb(18, 52, 86)");
  await page.getByRole("button",{name:"Reset Waveform background",exact:true}).click();
  await expect(background).toHaveValue("#171513");
  await page.getByRole("tab",{name:"UI",exact:true}).click();
  await expect(width).toHaveValue("600");
  await page.getByRole("button",{name:"Reset Card width",exact:true}).click();
  await expect(width).toHaveValue("560");
  await page.getByRole("tab",{name:"Theme",exact:true}).click();
  await page.getByLabel("Knob gradient dark",{exact:true}).fill("#334455");
  await expect(page.getByRole("article",{name:"Filter",exact:true}).locator(".card-knob-dial").first()).toHaveCSS("background-color","rgb(51, 68, 85)");
  await expect(page.getByRole("article",{name:"Filter",exact:true}).locator(".card-knob-dial").first()).toHaveCSS("background-image","none");
  await page.getByRole("checkbox",{name:"Knob gradient",exact:true}).uncheck();
  await page.getByRole("button",{name:"Reset Knob gradient",exact:true}).click();
  await expect(page.getByRole("checkbox",{name:"Knob gradient",exact:true})).toBeChecked();
});

test("save and switch a theme from the playground and workspace settings",async({page})=>{
  test.setTimeout(60_000);
  await page.goto("/?playground=1");
  await page.getByLabel("Card surface",{exact:true}).fill("#334455");
  await page.getByLabel("Waveform background",{exact:true}).fill("#112233");
  await page.getByLabel("Tile dark",{exact:true}).fill("#123456");
  await page.getByLabel("Tile light",{exact:true}).fill("#fedcba");
  await page.getByLabel("Canvas style",{exact:true}).selectOption("tiled");
  await page.getByLabel("Canvas background",{exact:true}).selectOption("grid");
  await page.getByRole("textbox",{name:"Theme name",exact:true}).fill("My blue theme");
  await page.getByRole("button",{name:"Make theme",exact:true}).click();
  await expect(page.locator(".playground-sidebar [role=status]")).toContainText("Theme saved");
  await page.goto("/");
  await page.getByRole("button",{name:"Sound",exact:true}).click();
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  const select=page.getByLabel("Active theme",{exact:true});
  await expect(select).toHaveValue("original");
  await select.selectOption({label:"My blue theme"});
  await expect(page.locator(".canvas-wrap .sound-thing").first()).toHaveCSS("background-image",/rgb\(51, 68, 85\)/);
  // Canvas tiled layer + grid overlay + tile colors came with the theme.
  await expect(page.getByLabel("Canvas style",{exact:true})).toHaveValue("tiled");
  await expect(page.locator('.settings-segmented [data-background="grid"]')).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".canvas-wrap .react-flow__background path")).not.toHaveCount(0);
  await expect(page.locator(".canvas-wrap .canvas-tiles")).toHaveCSS("background-image",/rgb\(18, 52, 86\)/);
  await expect(page.locator(".canvas-wrap .canvas-tiles")).toHaveCSS("background-image",/rgb\(254, 220, 186\)/);
  await page.reload();
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  await expect(select.locator("option:checked")).toHaveText("My blue theme");
  // Theme editor is closed by default since 0.130; open it for its controls.
  await page.getByText("Theme editor",{exact:true}).click();
  await expect(page.getByRole("button",{name:"Delete my theme",exact:true})).toBeVisible();
  await page.getByLabel("Card surface",{exact:true}).fill("#556677");
  await page.getByRole("textbox",{name:"Theme name",exact:true}).fill("My second theme");
  await page.getByRole("button",{name:"Save as my theme",exact:true}).click();
  await expect(select.locator("option:checked")).toHaveText("My second theme");
  await page.getByRole("button",{name:"Reset appearance",exact:true}).click();
  await expect(select).toHaveValue("original");
  await expect(page.locator('.settings-segmented [data-background="dots"]')).toHaveAttribute("aria-pressed","true");
  await expect(page.getByLabel("Canvas style",{exact:true})).toHaveValue("canvas");
  await expect(page.locator(".canvas-wrap .canvas-tiles")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Delete my theme",exact:true})).toHaveCount(0);
  await select.selectOption({label:"Midnight"});
  await expect(select).toHaveValue("midnight");
  await expect(page.getByText(/is an app theme/)).toBeVisible();
  await select.selectOption({label:"My blue theme"});
  await page.goto("/?playground=1");
  await page.getByRole("button",{name:"Original",exact:true}).click();
  await expect(page.getByLabel("Card surface",{exact:true})).toHaveValue("#334455");
  await expect(page.getByLabel("Waveform background",{exact:true})).toHaveValue("#112233");
});

test("sample trim and fade knobs support normal bookmark controls",async({page})=>{
  await page.goto("/?playground=1");
  const sample=page.getByRole("article",{name:"Sound",exact:true});
  for(const label of ["Start","End","Fade In","Fade Out"]){
    const knob=sample.getByRole("slider",{name:label,exact:true});
    const value=await knob.inputValue();
    await knob.press("Alt+b");
    const recall=sample.getByRole("button",{name:`Recall ${label} bookmark 1`,exact:true});
    await expect(recall).toBeAttached();
    await knob.press(label==="End"?"ArrowDown":"ArrowUp");
    await recall.click();
    await expect(knob).toHaveValue(value);
  }
});

test("playground canvas tiled layer previews behind dots, grid, poles and none with color and spacing",async({page})=>{
  await page.goto("/?playground=1");
  // Background choice lives in the Theme tab (it saves into a theme).
  const background=page.getByLabel("Canvas background",{exact:true});
  await expect(background).toHaveValue("dots");
  const pattern=page.locator(".playground-canvas .react-flow__background pattern");
  await expect(pattern).toHaveCount(1);
  await page.getByRole("tab",{name:"UI",exact:true}).click();
  const spacing=page.getByLabel("Grid spacing",{exact:true});
  const patternWidth=async()=>Number(await pattern.first().getAttribute("width"));
  const beforeWidth=await patternWidth();
  await spacing.fill("168");
  // Pattern width is grid pitch scaled by the current zoom (0.62 initially).
  await expect.poll(patternWidth).toBeGreaterThan(beforeWidth*1.3);
  await page.getByRole("tab",{name:"Theme",exact:true}).click();
  await background.selectOption("grid");
  await expect(page.locator(".playground-canvas .react-flow__background path")).not.toHaveCount(0);
  await background.selectOption("poles");
  await expect.poll(() => page.locator(".playground-canvas .canvas-pole").count()).toBeGreaterThan(2);
  // Tiles is not a background mode: it is the Canvas tiled theme layer,
  // drawn behind whichever overlay is chosen (poles here).
  await expect(background.locator("option[value=tiles]")).toHaveCount(0);
  await page.getByLabel("Canvas style",{exact:true}).selectOption("tiled");
  await expect(page.locator(".playground-canvas .canvas-tiles")).toHaveCount(1);
  await expect(page.locator(".playground-canvas .canvas-tiles")).toHaveCSS("background-image",/conic-gradient/);
  await expect.poll(() => page.locator(".playground-canvas .canvas-pole").count()).toBeGreaterThan(2);
  // The two tile colors are theme colors, chosen right here.
  await page.getByLabel("Tile dark",{exact:true}).fill("#123456");
  await page.getByLabel("Tile light",{exact:true}).fill("#fedcba");
  await expect(page.locator(".playground-canvas .canvas-tiles")).toHaveCSS("background-image",/rgb\(18, 52, 86\)/);
  await expect(page.locator(".playground-canvas .canvas-tiles")).toHaveCSS("background-image",/rgb\(254, 220, 186\)/);
  // Grid and dots draw over the tiles; None leaves just the tiles.
  await background.selectOption("grid");
  await expect(page.locator(".playground-canvas .canvas-tiles")).toHaveCount(1);
  await expect(page.locator(".playground-canvas .react-flow__background path")).not.toHaveCount(0);
  await background.selectOption("dots");
  await expect(page.locator(".playground-canvas .canvas-tiles")).toHaveCount(1);
  await expect(page.locator(".playground-canvas .react-flow__background pattern")).toHaveCount(1);
  await background.selectOption("none");
  await expect(page.locator(".playground-canvas .react-flow__background")).toHaveCount(0);
  await expect(page.locator(".playground-canvas .canvas-pole")).toHaveCount(0);
  await expect(page.locator(".playground-canvas .canvas-tiles")).toHaveCount(1);
  // Plain Canvas removes the checker layer.
  await page.getByLabel("Canvas style",{exact:true}).selectOption("canvas");
  await expect(page.locator(".playground-canvas .canvas-tiles")).toHaveCount(0);
  await expect(page.getByLabel("Grid / dots",{exact:true})).toBeVisible();
  // Preview cards match the app: no giant letter badges.
  await expect(page.locator(".playground-canvas .object-mark")).toHaveCount(0);
  // Preview-only: reload keeps the choice, workspace is untouched.
  await page.reload();
  await expect(page.getByLabel("Canvas background",{exact:true})).toHaveValue("none");
});

test("playground Theme and UI tabs separate theme saves from UI design",async({page})=>{
  await page.goto("/?playground=1");
  const themeTab=page.getByRole("tab",{name:"Theme",exact:true});
  const uiTab=page.getByRole("tab",{name:"UI",exact:true});
  await expect(themeTab).toHaveAttribute("aria-selected","true");
  // Theme tab: palettes, colors, Make theme. No UI sizes.
  await expect(page.getByText("Colors, gradients and canvas background — these save into a theme.")).toBeVisible();
  await expect(page.getByLabel("Canvas background",{exact:true})).toBeVisible();
  await expect(page.getByLabel("Canvas style",{exact:true})).toBeVisible();
  await expect(page.getByLabel("Tile dark",{exact:true})).toBeAttached();
  await expect(page.getByRole("button",{name:"Midnight",exact:true})).toBeVisible();
  await expect(page.getByLabel("Card surface",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Make theme",exact:true})).toBeVisible();
  await expect(page.getByRole("slider",{name:"Card width",exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Export design",exact:true})).toHaveCount(0);
  // Preview canvas stays visible on both tabs.
  await expect(page.getByLabel("Preview canvas")).toBeVisible();
  await uiTab.click();
  await expect(uiTab).toHaveAttribute("aria-selected","true");
  await expect(page.getByText(/UI only, not saved into a theme/)).toBeVisible();
  await expect(page.getByRole("slider",{name:"Card width",exact:true})).toBeVisible();
  await expect(page.getByRole("slider",{name:"Drum pad width",exact:true})).toBeAttached();
  await expect(page.getByLabel("Canvas background",{exact:true})).toHaveCount(0);
  await expect(page.getByLabel("Canvas style",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Export design",exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Make theme",exact:true})).toHaveCount(0);
  await expect(page.getByLabel("Preview canvas")).toBeVisible();
  // Tab choice persists in playground storage.
  await page.reload();
  await expect(page.getByRole("tab",{name:"UI",exact:true})).toHaveAttribute("aria-selected","true");
});

test("playground selected ring uses the preview card's own color", async ({page})=>{
  await page.goto("/?playground=1");
  const node=page.locator(".playground-canvas .react-flow__node[data-id=preview-sample]");
  await expect(node).toBeVisible();
  await node.getByRole("button",{name:"Card color",exact:true}).click();
  await page.getByRole("button",{name:"Card color green",exact:true}).click();
  const wave=(await node.locator(".waveform-editor").boundingBox())!;
  await page.mouse.click(wave.x+wave.width/2,wave.y+wave.height/2);
  await expect(node).toHaveClass(/selected/);
  const ring=await node.locator(".sound-thing").evaluate(el=>{
    const style=getComputedStyle(el);
    return {border:style.borderTopColor,outline:style.outlineColor};
  });
  expect(ring.border).toBe("rgb(120, 185, 149)"); // green #78b995
  expect(ring.outline).toBe("rgb(120, 185, 149)");
});

test("playground previews recent chrome and Theme/UI controls affect it", async ({page})=>{
  test.setTimeout(60_000);
  await page.goto("/?playground=1");
  // Top bar: Project left, Add middle, View right.
  const topbar=page.locator(".playground-topbar");
  await expect(topbar.getByRole("group",{name:"Project"})).toBeVisible();
  await expect(topbar.getByRole("group",{name:"Add"})).toBeVisible();
  await expect(topbar.getByRole("group",{name:"View"})).toBeVisible();
  await expect(topbar.getByRole("button",{name:"Sequencer",exact:true})).toBeVisible();
  // Sequencer example card with painted steps.
  const sequencer=page.getByRole("article",{name:"Sequencer Sequencer"});
  await expect(sequencer).toBeAttached();
  await expect(sequencer.getByRole("button",{name:"Drum rack step 1",exact:true})).toHaveAttribute("aria-pressed","true");
  // Bottom transport + toast + master EQ panel.
  const footer=page.locator(".playground-statusbar");
  // Scenes strip (real panel): portals into the strip host above the
  // statusbar, stays open on canvas click, Scenes button collapses it.
  await footer.getByRole("button",{name:"Scenes",exact:true}).click();
  const strip=page.locator("#scene-strip-host");
  await expect(strip.getByRole("group",{name:"Live scenes"})).toBeVisible();
  await expect(strip.getByRole("button",{name:/Scene 1 · 2/})).toBeVisible();
  await page.mouse.click(700,300);
  await expect(strip.getByRole("group",{name:"Live scenes"})).toBeVisible();
  await footer.getByRole("button",{name:"Scenes",exact:true}).click();
  await expect(strip.getByRole("group",{name:"Live scenes"})).toHaveCount(0);
  // Record options popover opens upward from the bottom transport.
  await footer.locator(".record-menu summary").click();
  const recordOptions=footer.locator(".record-options");
  await expect(recordOptions).toBeVisible();
  const recordBox=(await recordOptions.boundingBox())!;
  const summaryBox=(await footer.locator(".record-menu summary").boundingBox())!;
  expect(recordBox.y+recordBox.height).toBeLessThanOrEqual(summaryBox.y+1);
  await expect(footer.getByLabel("Recording source")).toBeVisible();
  await footer.locator(".record-menu summary").click();
  // Perform in the bottom Transport, Wires in View, like the workspace.
  await footer.getByRole("button",{name:"Perform",exact:true}).click();
  await expect(page.locator(".playground-canvas")).toHaveAttribute("data-performance-mode","true");
  await footer.getByRole("button",{name:"Perform",exact:true}).click();
  await expect(topbar.getByText("Wires",{exact:true})).toBeVisible();
  await expect(footer.getByRole("button",{name:"Play all"})).toBeVisible();
  await footer.getByRole("button",{name:"Emergency mute",exact:true}).click();
  await expect(footer.getByRole("button",{name:"Emergency mute",exact:true})).toHaveAttribute("aria-pressed","true");
  await footer.getByRole("button",{name:"Emergency mute",exact:true}).click();
  await footer.getByRole("button",{name:"EQ",exact:true}).click();
  const eq=page.getByRole("dialog",{name:"Master EQ"});
  await expect(eq).toBeVisible();
  await eq.getByRole("button",{name:"Bypass",exact:true}).click();
  await expect(eq.getByRole("button",{name:"Bypass",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.keyboard.press("Escape");
  // Files browser rows with a divider line (no literal --- text).
  await topbar.getByRole("button",{name:"Files",exact:true}).click();
  const files=page.getByRole("complementary",{name:"Files preview"});
  await expect(files.getByText("Recent projects")).toBeVisible();
  await expect(files.getByText("In canvas")).toBeVisible();
  await expect(files.locator(".files-separator")).toHaveText("");
  await expect(files.locator(".files-separator")).toHaveCSS("height", "1px");
  await expect(files.getByRole("button",{name:"kick.wav",exact:true})).toBeVisible();
  await files.getByRole("button",{name:"Close Files preview"}).click();
  // Settings audio-input meters, multi-select.
  await topbar.getByRole("button",{name:"Settings",exact:true}).click();
  const settings=page.getByRole("complementary",{name:"Settings preview"});
  await expect(settings.getByRole("meter",{name:"USB Interface Ch 1 level"})).toHaveAttribute("aria-valuenow","72");
  await settings.locator("input[name=audio-input][value=mic]").check();
  await expect(settings.getByRole("meter",{name:"Built-in Mic level"})).toHaveAttribute("aria-valuenow","55");
  await settings.getByRole("button",{name:"Close Settings preview"}).click();
  // UI tab component catalog: transport strip, overview Arm, sensitivity, steps.
  await page.getByRole("tab",{name:"UI",exact:true}).click();
  await expect(page.getByRole("group",{name:"Transport strip example"})).toBeVisible();
  const tile=page.getByRole("group",{name:"Overview tile example"});
  await expect(tile.getByRole("button",{name:"Arm",exact:true})).toHaveAttribute("aria-pressed","true");
  await expect(tile.getByRole("button",{name:"Play groove",exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Randomize knobs example"})).toBeVisible();
  await expect(page.getByText(/Demo project — press/)).toBeVisible();
  await page.getByRole("slider",{name:"Sensitivity example"}).fill("80");
  await expect(page.getByRole("slider",{name:"Sensitivity example"})).toHaveValue("80");
  const step=page.getByRole("button",{name:"Example step 2",exact:true});
  await expect(step).toHaveAttribute("aria-pressed","false");
  await step.click();
  await expect(step).toHaveAttribute("aria-pressed","true");
  // Theme color drives the chrome; UI sizes drive bar padding/button height.
  await page.getByRole("tab",{name:"Theme",exact:true}).click();
  await page.getByLabel("Control surface",{exact:true}).fill("#123456");
  await expect(topbar).toHaveCSS("background-color","rgb(18, 52, 86)");
  await expect(footer).toHaveCSS("background-color","rgb(18, 52, 86)");
  await page.getByRole("tab",{name:"UI",exact:true}).click();
  await page.getByRole("slider",{name:"Bar padding",exact:true}).fill("14");
  await expect(topbar).toHaveCSS("padding-top","14px");
  await page.getByRole("slider",{name:"Button height",exact:true}).fill("40");
  const performBox=await footer.getByRole("button",{name:"Perform",exact:true}).boundingBox();
  expect(performBox!.height).toBeGreaterThanOrEqual(40);
  // Zooming out to fit shows real overview tiles with Arm.
  await page.getByRole("button",{name:"Fit view",exact:true}).click();
  await expect(page.locator(".playground-canvas .card-overview").first()).toBeVisible();
  await expect(page.locator(".playground-canvas .overview-arm[aria-pressed=true]").first()).toBeVisible();
});

test("preview=true alias opens the playground",async({page})=>{
  await page.goto("/?preview=true");
  await expect(page.getByRole("complementary",{name:"Appearance controls"})).toBeVisible({timeout:15_000});
  await expect(page.locator(".app-shell")).toHaveCount(0);
});
