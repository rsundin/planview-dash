// The small control in the corner of the picture: what the rooms' colours mean, with a
// scale under it on a floor plan, and on the overview the switch for the heat view.

import { el } from '../util.js';
import { t } from '../i18n.js';
import { heatSpan } from '../heat.js';
import { co2Range, humidityRange } from '../layers.js';

export function createLayerControl({ site, choice, onHeat }) {
  const seg = el('div', { class: 'seg layer-seg', role: 'group', 'aria-label': t('layer.label') });
  const low = el('span'), mid = el('span'), high = el('span');
  const legend = el('div', { class: 'layer-legend', 'aria-hidden': 'true' }, el('span', { class: 'layer-bar' }), el('span', { class: 'layer-ends' }, low, mid, high));
  let heatOn = false;
  const heat = el('button', { class: 'chip heat-toggle', type: 'button', 'aria-pressed': 'false', onclick: () => {
    heatOn = !heatOn;
    heat.setAttribute('aria-pressed', String(heatOn));
    heat.classList.toggle('is-active', heatOn);
    onHeat(heatOn);
    scale(heatOn ? 'temperature' : null);
  } }, t('layer.heat'));
  const root = el('div', { class: 'layers', hidden: true }, heat, seg, legend);

  function scale(layer) {
    legend.hidden = !layer;
    if (!layer) return;
    legend.dataset.layer = layer;
    const span = heatSpan(site);
    const [a, b, c] = {
      temperature: [`−${span}°`, t('layer.right'), `+${span}°`],
      humidity: [`${humidityRange(site)[0]} %`, '', `${humidityRange(site)[1]} %`],
      co2: [`${co2Range(site)[0]}`, '', `${co2Range(site)[1]} ppm`],
      power: ['0', '', '2 kW'],
    }[layer];
    low.textContent = a; mid.textContent = b; high.textContent = c;
  }

  return {
    el: root,
    // On a floor plan: the layers it has sensors for. A plan with only temperature shows
    // just the scale.
    plan(available) {
      heat.hidden = true;
      root.hidden = !available.length;
      seg.hidden = available.length < 2;
      const draw = () => {
        const now = choice.for(available);
        seg.replaceChildren(...available.map((k) => el('button', { type: 'button', class: k === now ? 'is-active' : null, 'aria-pressed': String(k === now), 'data-layer': k,
          onclick: () => { choice.set(k); draw(); seg.querySelector(`[data-layer="${k}"]`)?.focus(); } }, t(`layer.${k}`))));
        scale(now);
      };
      if (available.length) draw();
    },
    overview(hasHeat) {
      root.hidden = !hasHeat;
      heat.hidden = !hasHeat;
      seg.hidden = true;
      scale(heatOn ? 'temperature' : null);
    },
  };
}
