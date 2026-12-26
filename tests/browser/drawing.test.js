// The setup guide's drawing board (js/ui/setup/board.js): the overview picture with its
// tools, windows and lamps suggested from the picture with every lamp on, rooms found from
// one tap on a floor plan, and a floor plan drawn on the grid.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, harness, check } = require('./lib');

const env = setup();

// A drawing of a floor plan, black walls [x, y, w, h] on white, as a file for an upload field.
async function paint(page, name, w, h, walls) {
  const url = await page.evaluate(([w, h, walls]) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#111';
    for (const r of walls) g.fillRect(...r);
    return c.toDataURL('image/png');
  }, [w, h, walls]);
  return { name, mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') };
}
async function guide(step, raw = null) {
  const page = await harness(env, '?site=example-house', raw ? { prepare: async (p) => { await p.route('**/sites/example-house/site.json', (r) => r.fulfill({ json: raw })); } } : {});
  await page.locator('.top-actions .chip', { hasText: 'Setup' }).click();
  await page.locator('.setup-step', { hasText: step }).click();
  return page;
}
// drag([x, y], [x, y]) and tap([x, y]) in the drawing's own units.
function hand(page) {
  const at = ([x, y]) => page.evaluate(([x, y]) => {
    const svg = document.querySelector('.board-svg');
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
    return [p.x, p.y];
  }, [x, y]);
  return {
    async drag(a, b) { await page.mouse.move(...await at(a)); await page.mouse.down(); await page.mouse.move(...await at(b), { steps: 4 }); await page.mouse.up(); },
    async tap(a) { await page.mouse.click(...await at(a)); },
  };
}
const save = async (page) => {
  await page.locator('.setup-head .chip', { hasText: 'Save' }).click();
  await page.waitForFunction(() => window.harness.saved.length > 0);
  return page.evaluate(() => window.harness.saved.at(-1));
};
const near = (a, b, by) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= by), `${JSON.stringify(a)} is not near ${JSON.stringify(b)}`);

test('overview board: windows, another like it, a lamp, undo, and cancel leaves nothing', async () => {
  const page = await guide('Overview picture');
  const { drag, tap } = hand(page);
  const count = await page.evaluate(() => [window.__pvdRun.site.raw.overview.windows.length, window.__pvdRun.site.raw.overview.zones.length]);
  await page.locator('button', { hasText: 'Open the picture' }).click();
  await page.locator('[data-tool=window]').click();
  await drag([500, 600], [560, 660]);
  await page.locator('.board-inspect select').selectOption('office');
  await page.locator('.board-inspect button', { hasText: 'Another like this' }).click();
  assert.equal(await page.locator('.board-inspect select').inputValue(), 'office', 'the copy has the same room');
  // One corner by itself: a window seen at an angle is not a rectangle.
  await tap([530, 630]);
  await drag([560, 600], [540, 615]);
  await page.locator('[data-tool=lamp]').click();
  await tap([700, 700]);
  await page.locator('.board-inspect select').first().selectOption('light.kitchen_counter');
  await tap([760, 720]);
  await page.keyboard.press('Control+z');
  await page.locator('.board-done').click();
  await page.locator('button', { hasText: 'Open the picture' }).click();
  await page.locator('[data-tool=window]').click();
  await drag([300, 700], [340, 760]);
  await page.locator('.board .chip', { hasText: 'Cancel' }).click();

  const ov = (await save(page)).overview;
  assert.equal(ov.windows.length, count[0] + 2);
  assert.equal(ov.zones.length, count[1] + 1);
  const [a, b] = ov.windows.slice(-2);
  assert.equal(a.room, 'office');
  near(a.area.flat(), [500, 600, 540, 615, 560, 660, 500, 660], 2);
  assert.equal(b.area[1][0] - b.area[0][0], 60);
  assert.deepEqual(ov.zones.at(-1).lights, ['light.kitchen_counter']);
  near(ov.zones.at(-1).lamps[0].at, [700, 700], 2);
  check(page);
});

test('overview board: the evening preview is the overview itself, and leaves the dashboard alone', async () => {
  const page = await guide('Overview picture');
  await page.locator('button', { hasText: 'Open the picture' }).click();
  await page.locator('.board .chip', { hasText: 'Show the evening' }).click();
  const zones = page.locator('.board-preview .ov-zone');
  assert.ok(await zones.count() > 0);
  assert.equal(await page.locator('.board-preview .ov-zone:not(.is-on)').count(), 0, 'every lamp is on in the preview');
  await page.locator('.board .chip', { hasText: 'Show the evening' }).click();
  assert.equal(await page.locator('.board-preview').count(), 0);
  check(page);
});

test('the lights-on picture suggests windows and lamps, one at a time', async () => {
  const site = { format: 1, name: 'Test', language: 'en', overview: { image: 'example_day.jpg', night_image: 'example_night.jpg', size: [1264, 848], buildings: [], windows: [], zones: [] },
    floorplans: [{ id: 'p', name: 'Plan', unit: 'px', outline: [[0, 0], [100, 0], [100, 100], [0, 100]], rooms: [{ id: 'den', name: 'Den', area: [[0, 0], [100, 0], [100, 100], [0, 100]], lights: [{ entity: 'light.den', at: [50, 50] }] }] }] };
  const page = await guide('Overview picture', site);
  // The evening picture, with two lit windows and a lamp painted on it.
  const url = await page.evaluate(async () => {
    const img = new Image();
    img.src = window.__pvdRun.site.asset('example_night.jpg');
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 1264; c.height = 848;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    x.fillStyle = '#ffd890';
    x.fillRect(400, 400, 60, 70); x.fillRect(500, 400, 60, 70);
    const g = x.createRadialGradient(900, 300, 2, 900, 300, 22);
    g.addColorStop(0, '#fff4d8'); g.addColorStop(0.5, '#ffd890'); g.addColorStop(1, 'rgba(255, 216, 144, 0)');
    x.fillStyle = g; x.fillRect(870, 270, 60, 60);
    return c.toDataURL('image/png');
  });
  await page.locator('.setup-pic', { hasText: 'Lights-on picture' }).locator('input[type=file]').setInputFiles({ name: 'lit.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') });
  await page.locator('button', { hasText: 'Find windows and lamps' }).click();
  const box = page.locator('.board-inspect');
  await box.locator('strong', { hasText: 'A window? (3 left)' }).waitFor();
  assert.ok(await box.locator('button', { hasText: 'Add' }).isDisabled(), 'a window needs its room');
  await box.locator('select').selectOption('den');
  await box.locator('button', { hasText: 'Add' }).click();
  await box.locator('strong', { hasText: 'A window? (2 left)' }).waitFor();
  assert.equal(await box.locator('select').inputValue(), 'den', 'the next one starts from the same room');
  await box.locator('button', { hasText: 'Skip' }).click();
  await box.locator('strong', { hasText: 'A lamp? (1 left)' }).waitFor();
  await box.locator('select').selectOption('light.den');
  await box.locator('button', { hasText: 'Add' }).click();
  await page.locator('.board-done').click();
  const ov = (await save(page)).overview;
  assert.equal(ov.lit_image, 'overview_lit.png');
  assert.equal(ov.windows.length, 1);
  assert.equal(ov.windows[0].room, 'den');
  const w = ov.windows[0].area.map((p) => p[0]);
  assert.ok(Math.abs(Math.max(...w) - Math.min(...w) - 60) < 8);
  assert.deepEqual(ov.zones[0].lights, ['light.den']);
  near(ov.zones[0].lamps[0].at, [900, 300], 8);
  check(page);
});

test('floor plan: a tap finds the room, tiles from the quick start follow the walls', async () => {
  const tile = (id, x) => ({ id, name: id, area: [[x, 0], [x + 300, 0], [x + 300, 400], [x, 400]], lights: [{ entity: `light.${id}`, at: [x + 150, 200] }] });
  const page = await guide('Floor plans', { format: 1, name: 'Test', language: 'en', floorplans: [{ id: 'p', name: 'Ground', layout: 'tiles', outline: [[0, 0], [600, 0], [600, 400], [0, 400]], rooms: [tile('den', 0), tile('hall', 300)] }] });
  const { drag, tap } = hand(page);
  // Three rooms with black walls and a doorway between the first two.
  const plan = await paint(page, 'plan.png', 800, 600, [[20, 20, 760, 14], [20, 566, 760, 14], [20, 20, 14, 560], [766, 20, 14, 560], [390, 20, 14, 200], [390, 280, 14, 300], [404, 300, 376, 14]]);
  const section = page.locator('.setup-section', { has: page.locator('h3', { hasText: /^Ground$/ }) });
  await section.locator('input[type=file]').setInputFiles(plan);
  await section.locator('button', { hasText: 'Draw the rooms on the picture' }).click();
  await page.waitForTimeout(300); // the picture is read
  // The first tile covers most of the left room: dragged into it, then told to follow the walls.
  await tap([200, 300]);
  await page.locator('.board-inspect button', { hasText: 'Follow the walls' }).click();
  await page.locator('.board-msg', { hasText: 'Found the walls' }).waitFor();
  // The other one goes to the lower right room by its corners.
  await tap([600, 100]);
  await page.locator('.board-inspect button', { hasText: 'Remove' }).click();
  await page.locator('[data-tool=room]').click();
  await tap([600, 150]);
  await page.locator('.board-msg', { hasText: 'Found the walls' }).waitFor();
  await drag([410, 320], [760, 560]);
  await page.locator('[data-tool=window]').click();
  await drag([100, 27], [250, 27]);
  await page.locator('.board-row input[type=number]').fill('90');
  await page.locator('.board-done').click();
  const p = (await save(page)).floorplans[0];
  assert.equal(p.rooms.length, 3);
  const box = (a) => { const x = a.map((q) => q[0]), y = a.map((q) => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  near(box(p.rooms[0].area), [34, 34, 390, 566], 8);
  assert.equal(p.rooms[0].redraw, undefined);
  assert.equal(p.rooms[0].lights[0].entity, 'light.den');
  near(box(p.rooms[1].area), [404, 34, 766, 300], 8);
  near(box(p.rooms[2].area), [410, 320, 760, 560], 14);
  assert.equal(p.windows.length, 1);
  assert.equal(p.north, 90);
  check(page);
});

test('floor plan: drawn on the grid in metres, it works without a picture', async () => {
  const page = await guide('Floor plans');
  const { drag, tap } = hand(page);
  await page.locator('button', { hasText: 'Draw a floor plan' }).click();
  await drag([1000, 1000], [5030, 4020]);
  // The next room starts in the first one's corner.
  await drag([5000, 1000], [8000, 4000]);
  assert.equal(await page.locator('.board-item').count(), 2);
  assert.match(await page.locator('.board-item.is-selected text').textContent(), /3 × 3 m/);
  // A tapped room has its corners: the right side out by a metre, still a rectangle.
  await tap([6500, 2000]);
  await drag([8000, 4000], [9000, 4000]);
  await page.locator('.board-inspect input').fill('Studio');
  await page.locator('.board-done').click();
  const section = page.locator('.setup-section', { has: page.locator('h3', { hasText: /^Floor plan 3$/ }) });
  const [file] = await Promise.all([page.waitForEvent('download'), section.locator('button', { hasText: 'Save as a picture' }).click()]);
  assert.equal(file.suggestedFilename(), 'floor_plan_3.png');
  const cfg = await save(page);
  const p = cfg.floorplans.at(-1);
  assert.equal(p.layout, 'drawn');
  assert.deepEqual(p.rooms.map((r) => r.area), [
    [[200, 200], [4200, 200], [4200, 3200], [200, 3200]],
    [[4200, 200], [8200, 200], [8200, 3200], [4200, 3200]],
  ]);
  assert.equal(p.rooms[1].name, 'Studio');
  assert.deepEqual(p.outline[2], [8400, 3400]);
  check(page);
  // And as a dashboard.
  const shown = await harness(env, '?site=example-house', { prepare: async (q) => { await q.route('**/sites/example-house/site.json', (r) => r.fulfill({ json: { ...cfg, overview: undefined, floorplans: [p] } })); } });
  assert.equal(await shown.locator('.fp-drawn-floor').count(), 2);
  assert.equal(await shown.locator('.fp-name', { hasText: /studio/i }).count(), 1);
  check(shown);
});

test('the drawing board works with the keyboard and on a phone', async () => {
  const page = await guide('Overview picture');
  await page.setViewportSize({ width: 390, height: 780 });
  await page.locator('button', { hasText: 'Open the picture' }).click();
  await page.locator('.board-item').first().focus();
  assert.equal(await page.locator('.board-item.is-selected').count(), 1);
  const x = () => page.locator('.board-item.is-selected polygon').getAttribute('points').then((p) => Number(p.split(',')[0]));
  const before = await x();
  await page.keyboard.press('Shift+ArrowRight');
  assert.equal(await x(), before + 10);
  await page.keyboard.press('Control+z');
  assert.equal(await x(), before);
  const over = await page.evaluate(() => { const b = document.querySelector('.board'); return b.scrollWidth - b.clientWidth; });
  assert.ok(over <= 0, `the board is ${over} px wider than the phone`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.board').count(), 0);
  assert.equal(await page.locator('.setup').count(), 1, 'Escape closes the board, not the guide');
  check(page);
});
