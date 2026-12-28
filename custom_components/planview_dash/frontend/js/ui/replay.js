// "Play the day": the button on the picture, and the bar with a slider while the last
// 24 hours are shown again (replay.js).

import { el, clamp, reducedMotion } from '../util.js';
import { t } from '../i18n.js';
import { STEP } from '../replay.js';

export function createReplayBar({ site, replay, say, signal }) {
  let timer = null;
  const time = (ms) => {
    const d = new Date(ms);
    return d.toLocaleString(site.locale, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  };
  const start = el('button', { class: 'chip replay-start', type: 'button', onclick: begin }, t('replay.start'));
  const at = el('output', { class: 'mono replay-at' });
  const slider = el('input', { type: 'range', step: STEP, 'aria-label': t('replay.slider'), oninput: () => { play(false); replay.show(Number(slider.value)); } });
  const playBtn = el('button', { class: 'chip', type: 'button', onclick: () => play(!timer) });
  const bar = el('div', { class: 'replay-bar', hidden: true, role: 'group', 'aria-label': t('replay.start') },
    playBtn, slider, at,
    el('button', { class: 'chip chip-primary', type: 'button', onclick: () => { replay.stop(); start.focus(); } }, t('replay.now')));

  async function begin() {
    start.disabled = true;
    start.textContent = t('replay.loading');
    try {
      await replay.start();
      if (!replay.on) return;
      playBtn.focus();
      play(!reducedMotion());
    } catch (e) {
      console.warn('PlanView Dash: no history to replay', e);
      say(t('replay.failed'));
    } finally {
      start.disabled = false;
      start.textContent = t('replay.start');
    }
  }

  // The day in about a minute, five minutes at a time.
  function play(on) {
    clearInterval(timer);
    timer = null;
    if (on && replay.range) {
      if (replay.at >= replay.range.to) replay.show(replay.range.from);
      timer = setInterval(() => {
        if (document.hidden) return;
        replay.show(replay.at + STEP);
        if (replay.at >= replay.range.to) play(false);
      }, 200);
    }
    playBtn.textContent = t(timer ? 'replay.pause' : 'replay.play');
  }

  replay.onChange(() => {
    const on = replay.on;
    document.body.classList.toggle('is-replay', on);
    bar.hidden = !on;
    start.hidden = on;
    if (!on) { play(false); return; }
    slider.min = replay.range.from;
    slider.max = replay.range.to;
    slider.value = clamp(replay.at, replay.range.from, replay.range.to);
    const text = time(replay.at);
    at.textContent = text;
    slider.setAttribute('aria-valuetext', text);
  });
  signal?.addEventListener('abort', () => clearInterval(timer));
  play(false);
  return { start, bar };
}
