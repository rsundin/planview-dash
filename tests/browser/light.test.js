// What the pictures show: light that fills its room, warm and cold, humidity and power,
// sun through the windows, the energy flow's fewer numbers, photographic light from the
// lights-on picture, and the last day replayed.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, setup, harness, check, assertNoOverflow } = require('./lib');

const env = setup();
const houseSite = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'sites', 'example-house', 'site.json'), 'utf8'));
const serve = (site) => (page) => page.route('**/sites/example-house/site.json', (route) => route.fulfill({ json: site }));
const still = (page) => page.evaluate(() => window.harness.stopTestData());
const toPlan = async (page) => {
  await page.locator('.views .tab[data-view="plan:house"]').click();
  await page.waitForFunction(() => document.querySelector('.stage').dataset.view === 'plan:house');
};
const set = (page, states) => page.evaluate((list) => {
  for (const [id, state, attributes] of list) {
    const s = window.store.get(id) ?? { entity_id: id, attributes: {} };
    window.store.update({ ...s, state: String(state), attributes: { ...s.attributes, ...attributes } });
  }
  window.store.flush();
}, states);
// A room's own polygon and what lies over it, by the room's place among the drawn rooms.
const room = (page, name) => page.locator(`.fp.is-active .fp-room[aria-label^="${name}"]`);

describe('light and warmth on the pictures', () => {
  test('a lit room shows at full strength, up to its walls; a dark one does not', async () => {
    const page = await harness(env, '?site=example-house');
    await still(page);
    await toPlan(page);
    const lights = await page.evaluate(() => window.__pvdRun.site.floorplans[0].rooms.flatMap((r) => r.lights.map((l) => l.entity)));
    await set(page, lights.map((id) => [id, 'off', {}]));
    assert.equal(await page.locator('.fp.is-active .fp-lit.is-on').count(), 0);
    const hall = await page.evaluate(() => window.__pvdRun.site.index.rooms.get('hall').lights[0].entity);
    await set(page, [[hall, 'on', { brightness: 255 }]]);
    const lit = page.locator('.fp.is-active .fp-lit.is-on');
    assert.equal(await lit.count(), 1);
    assert.ok(await lit.evaluate((n) => Number(n.style.opacity)) > 0.7);
    const clip = await lit.locator('image').getAttribute('clip-path');
    assert.ok(await page.evaluate((c) => document.querySelector(c.slice(4, -1)).querySelector('polygon').getAttribute('points').includes('945,290'), clip), 'cut off at the hall\'s walls');
    // Dimmed: less of it, and the arc round the lamp is shorter.
    await set(page, [[hall, 'on', { brightness: 51 }]]);
    assert.ok(await lit.evaluate((n) => Number(n.style.opacity)) < 0.3);
    assert.equal(await page.locator(`.fp.is-active .fp-lamp[data-entity="${hall}"]`).evaluate((n) => n.style.getPropertyValue('--level')), '20');
    check(page);
  });

  test('warm and cold are a scale, and the layers show humidity, carbon dioxide and power', async () => {
    const page = await harness(env, '?site=example-house');
    await still(page);
    await toPlan(page);
    const fill = (name) => room(page, name).evaluate((n) => n.style.fill);
    const temp = async (v) => { await set(page, [['climate.office', 'heat', { temperature: 21, current_temperature: v }]]); return fill('Office'); };
    const alpha = (c) => (c === 'transparent' ? 0 : Number(c.match(/[\d.]+(?=\)$)/)[0]));
    const [cold, right, warm, hot] = [await temp(19), await temp(21), await temp(22), await temp(23.5)];
    const [r, , b] = cold.match(/\d+/g).map(Number);
    assert.ok(b > r, `cold is blue: ${cold}`);
    assert.equal(alpha(right), 0, 'nothing where it is just right');
    assert.ok(alpha(warm) > 0 && alpha(warm) < alpha(hot), 'hotter is stronger');

    await page.locator('.layer-seg [data-layer=humidity]').click();
    assert.match(await room(page, 'Bathroom').getAttribute('aria-description'), /71 %/);
    assert.ok(alpha(await fill('Bathroom')) > 0.15);
    assert.equal(await page.locator('.layer-legend').getAttribute('data-layer'), 'humidity');
    await page.locator('.layer-seg [data-layer=power]').click();
    assert.match(await room(page, 'Kitchen').getAttribute('aria-description'), /952 W/, 'two devices added up');
    // Remembered on this device.
    await page.evaluate(() => { window.harness.navigateEdit(false); return window.harness.ready; });
    await toPlan(page);
    assert.equal(await page.locator('.layer-seg .is-active').getAttribute('data-layer'), 'power');
    check(page);
  });

  test('the building has its temperature at its top, and the heat view colours it', async () => {
    const page = await harness(env, '?site=example-house');
    await still(page);
    const climates = await page.evaluate(() => window.__pvdRun.site.index.climates);
    await set(page, climates.map((id) => [id, 'heat', { temperature: 21, current_temperature: 18, hvac_action: 'heating' }]));
    assert.equal(await page.locator('.ov-temp text').first().textContent(), '18.0°');
    assert.match(await page.locator('.ov-bld[data-building=house]').getAttribute('aria-description'), /18\.0°, heating/);
    await page.locator('.heat-toggle').click();
    assert.ok(await page.locator('.ov').evaluate((n) => n.classList.contains('is-heat')));
    assert.match(await page.locator('.ov-heat polygon').first().evaluate((n) => n.style.fill), /rgba\(70, 140, 255/);
    check(page);
    const site = houseSite();
    site.overview.temperature = false;
    const off = await harness(env, '?site=example-house', { prepare: serve(site) });
    assert.equal(await off.locator('.ov-temp').count(), 0);
    assert.ok(await off.locator('.heat-toggle').isHidden());
  });

  test('sun through the windows: on the right side of the house, gone behind clouds and at night', async () => {
    const page = await harness(env, '?site=example-house');
    await still(page);
    await toPlan(page);
    // north 20: the picture's right-hand side faces about east-south-east.
    const lit = () => page.evaluate(() => [...document.querySelectorAll('.fp.is-active .fp-sun')].filter((n) => Number(n.style.opacity) > 0.5).map((n) => n.getAttribute('points').split(' ').slice(0, 2).join(' ')));
    await set(page, [['weather.home', 'sunny', {}], ['sun.sun', 'above_horizon', { elevation: 20, azimuth: 70 }]]);
    const east = await lit();
    assert.ok(east.includes('690,500 690,605'), `the office faces the morning sun: ${east}`);
    assert.ok(!east.includes('78,385 78,870'), 'the living room does not');
    await set(page, [['sun.sun', 'above_horizon', { elevation: 20, azimuth: 250 }]]);
    assert.ok((await lit()).includes('78,385 78,870'), 'the evening sun reaches the living room');
    await set(page, [['weather.home', 'rainy', {}]]);
    assert.deepEqual(await lit(), []);
    await set(page, [['weather.home', 'sunny', {}], ['sun.sun', 'below_horizon', { elevation: -5, azimuth: 250 }]]);
    assert.deepEqual(await lit(), []);
    check(page);
  });

  test('the energy flow says each number once, and the ring and the gauge show the rest', async () => {
    const page = await harness(env, '?site=example-house');
    await still(page);
    const power = (o) => set(page, Object.entries({ solar: 0, grid: 0, battery: 0, car: 0, soc: 64, ...o }).map(([k, v]) => [{ solar: 'sensor.solar_power', grid: 'sensor.grid_power', battery: 'sensor.battery_power', car: 'sensor.car_charger_power', soc: 'sensor.battery_level' }[k], v, k === 'soc' ? {} : { unit_of_measurement: 'kW' }]));
    const onLines = () => page.locator('.ov-flow-tag.is-on:not([data-end])').count();
    await power({ grid: 2 });
    assert.equal(await onLines(), 0, 'the grid and the house say it');
    assert.equal(await page.locator('.ov-use-arc.is-grid').evaluate((n) => n.style.display), '');
    // Sun to house and car, grid to the car as well: only sun to car is said nowhere else.
    await power({ solar: 4, grid: 1, car: 3 });
    assert.equal(await onLines(), 1);
    const small = await page.locator('.ov-use-arc.is-solar').getAttribute('r');
    await power({ solar: 9, battery: -1, soc: 12 });
    assert.ok(Number(await page.locator('.ov-use-arc.is-solar').getAttribute('r')) > Number(small), 'a larger use, a larger ring');
    assert.equal(await page.locator('.ov-gauge:visible').getAttribute('data-level'), 'low');
    assert.match(await page.locator('.top-users li').first().textContent(), /Dishwasher.*890 W/);
    check(page);
  });

  test('photographic light: the lights-on picture shows where a lamp is on', async () => {
    const site = houseSite();
    site.overview.lit_image = 'example_day.jpg';
    const page = await harness(env, '?site=example-house', { prepare: serve(site) });
    await still(page);
    const zone = await page.evaluate(() => { const z = window.__pvdRun.site.overview.zones[0]; return { id: z.id, lights: z.lights }; });
    const windows = site.overview.windows.length;
    const shape = page.locator('mask .ov-photo-shape').nth(windows);
    await set(page, zone.lights.map((id) => [id, 'on', { brightness: 255, rgb_color: null, color_temp_kelvin: 2700, color_mode: 'color_temp' }]));
    assert.equal(await shape.evaluate((n) => n.style.opacity), '1');
    assert.match(await page.locator(`.ov-zone[data-zone="${zone.id}"]`).evaluate((n) => n.style.opacity), /calc/, 'and what is drawn steps back');
    await set(page, zone.lights.map((id) => [id, 'on', { rgb_color: [40, 80, 255], color_mode: 'rgb' }]));
    assert.equal(await shape.evaluate((n) => n.style.opacity), '0', 'a blue lamp is drawn: the picture only knows warm white');
    check(page);
    const lite = await harness(env, '?site=example-house&lite', { prepare: serve({ ...site, wall_screen: { lite: true } }) });
    assert.equal(await lite.locator('.ov-photo').count(), 0, 'light mode keeps the drawn light');
  });

  test('replay: the past is shown, nothing is switched, and an alarm ends it', async () => {
    const page = await harness(env, '?site=example-house');
    await still(page);
    await page.locator('.replay-start').click();
    await page.locator('.replay-bar').waitFor();
    await page.locator('.replay-bar .chip').first().click(); // pause
    const light = await page.evaluate(() => window.__pvdRun.site.index.lights[0]);
    const show = (hour) => page.evaluate(([h]) => {
      const { replay } = window.__pvdRun;
      let at = replay.range.from;
      while (new Date(at).getHours() !== h) at += 3e5;
      replay.show(at);
    }, [hour]);
    await show(3);
    assert.equal(await page.evaluate((id) => window.store.get(id).state, light), 'off');
    await show(20);
    assert.equal(await page.evaluate((id) => window.store.get(id).state, light), 'on');
    assert.match(await page.locator('.replay-at').textContent(), /20:00/);
    const live = await page.evaluate((id) => window.store.live(id).state, light);
    const calls = await page.evaluate(() => window.harness.calls.length);
    await page.locator('.ov-zonehit').first().dispatchEvent('pointerdown');
    await page.evaluate((id) => window.__pvdRun.adapter.call('light', 'turn_off', { entity_id: id }), light);
    assert.equal(await page.evaluate(() => window.harness.calls.length), calls, 'nothing is sent');
    await page.locator('.toast', { hasText: 'looking at the past' }).first().waitFor();
    await page.locator('.replay-bar .chip-primary').click();
    assert.equal(await page.evaluate((id) => window.store.get(id).state, light), live);
    assert.ok(await page.locator('.replay-bar').isHidden());

    await page.locator('.replay-start').click();
    await page.locator('.replay-bar').waitFor();
    await set(page, [['binary_sensor.kitchen_smoke', 'on', {}]]);
    assert.ok(await page.locator('.replay-bar').isHidden(), 'the alarm is now');
    await page.locator('.alert[data-level=alert]').waitFor();
    check(page);
  });

  test('Home Assistant\'s compressed history is read, attributes kept until they change', async () => {
    const page = await harness(env, '?site=example-house');
    const rows = await page.evaluate(async () => {
      const { readHistory } = await import('../../custom_components/planview_dash/frontend/js/adapters/history.js');
      return readHistory({ 'light.a': [{ s: 'on', a: { brightness: 120 }, lu: 1000 }, { s: 'on', lu: 1060.5, lc: 1000 }, { s: 'off', a: {}, lu: 1120 }], 'light.b': null });
    });
    assert.deepEqual(rows, { 'light.a': [{ t: 1e6, state: 'on', attributes: { brightness: 120 } }, { t: 1060500, state: 'on', attributes: { brightness: 120 } }, { t: 1120000, state: 'off', attributes: {} }], 'light.b': [] });
  });

  test('the sun\'s place from the time and the place on earth', async () => {
    const page = await harness(env, '?site=example-house');
    const p = await page.evaluate(async () => {
      const { sunPosition } = await import('../../custom_components/planview_dash/frontend/js/sun.js');
      return [Date.UTC(2026, 5, 21, 11, 0), Date.UTC(2026, 11, 21, 11, 0), Date.UTC(2026, 2, 20, 5, 0)].map((ms) => sunPosition(ms, [59.33, 18.07]));
    });
    // Stockholm: about 54° at midsummer noon, 7° at midwinter, and rising due east at the equinox.
    assert.ok(Math.abs(p[0].elevation - 54) < 1 && Math.abs(p[0].azimuth - 180) < 8, JSON.stringify(p[0]));
    assert.ok(Math.abs(p[1].elevation - 7.2) < 1, JSON.stringify(p[1]));
    assert.ok(Math.abs(p[2].elevation) < 2 && Math.abs(p[2].azimuth - 90) < 4, JSON.stringify(p[2]));
  });

  test('the new controls keep to a phone\'s width', async () => {
    const page = await harness(env, '?site=example-house', { width: 360, height: 740 });
    await assertNoOverflow(page, 'overview');
    await toPlan(page);
    await page.locator('.layer-seg').waitFor();
    await page.locator('.replay-start').click();
    await page.locator('.replay-bar').waitFor();
    await assertNoOverflow(page, 'floor plan in replay');
    check(page);
  });
});
