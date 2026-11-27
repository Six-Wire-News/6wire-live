/** Settings dialog — saved to this browser only (localStorage). */
import { CONFIG } from '../../../config.js';
import { h, ICONS } from '../core/dom.js';
import { onOptionsChange, options, resetOptions, session, setOptions } from '../core/options.js';

export function startSettings() {
  const dialog = document.getElementById('settings');
  const form = document.getElementById('settings-form');
  const openBtn = document.getElementById('btn-settings');
  const categoryBox = document.getElementById('settings-categories');
  openBtn.innerHTML = ICONS.settings;
  document.getElementById('settings-close').innerHTML = ICONS.close;
  document.getElementById('settings-override').hidden = session.overridden.length === 0;

  categoryBox.replaceChildren(...CONFIG.news.categories.map((c) => h('label', {},
    h('input', { type: 'checkbox', name: 'category', value: c.id }), h('span', {}, c.label))));

  function fill() {
    form.elements.theme.value = options.theme;
    form.elements.clock24h.checked = options.clock24h;
    form.elements.rotateSeconds.value = options.rotateSeconds;
    form.elements.markets.checked = options.markets;
    form.elements.ticker.checked = options.ticker;
    form.querySelectorAll('input[name="category"]').forEach((box) => { box.checked = options.categories.includes(box.value); });
  }

  function read(changed) {
    const categories = [...form.querySelectorAll('input[name="category"]:checked')].map((b) => b.value);
    const patch = {
      theme: form.elements.theme.value,
      clock24h: form.elements.clock24h.checked,
      markets: form.elements.markets.checked,
      ticker: form.elements.ticker.checked,
      categories,
    };
    // Only commit the number once it is a sensible value, so typing "1" on the way to "15" is harmless.
    const seconds = Number(form.elements.rotateSeconds.value);
    if (seconds >= 5 && seconds <= 120) patch.rotateSeconds = seconds;
    // At least one category must stay selected.
    if (!categories.length && changed?.name === 'category') { changed.checked = true; patch.categories = [changed.value]; }
    setOptions(patch);
  }

  form.addEventListener('change', (event) => read(event.target));
  document.getElementById('settings-reset').addEventListener('click', () => { resetOptions(); fill(); });
  onOptionsChange(() => { if (dialog.open) fill(); });

  function open() {
    if (dialog.open) return;
    fill();
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
  }
  openBtn.addEventListener('click', open);
  // Click on the backdrop closes the dialog.
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => openBtn.focus());

  return { open, isOpen: () => dialog.open };
}
