// Tips app: every onboarding objective in order, checked off as it is completed; a dismissed on-screen tip can be brought back here.
import { G, el } from '../core.js';
import { closePhone } from '../phoneshell.js';

export function renderTips(root, api) {
  const S = G.mods.story;
  const list = S?.tips ? S.tips() : [];
  const done = list.filter(t => t.state === 'done').length;
  root.append(el('h3', { style: 'margin:4px 0;color:var(--amber)' }, '💡 Tips'), el('p', { class: 'fine', style: 'margin:0 0 6px' }, list.length ? `${done} of ${list.length} done` : 'No tips right now.'));
  for (const t of list) {
    const ico = t.state === 'done' ? '✔' : t.state === 'now' ? '➤' : '○';
    const acts = t.state === 'now' ? el('div', { class: 'row', style: 'gap:6px;margin-top:6px;flex-wrap:wrap' },
      t.hidden ? el('button', { class: 'btn small', onclick: () => { S.showTip(); closePhone(); } }, 'Show on screen') : null,
      t.target && G.mods.apps?.setWaypoint ? el('button', { class: 'btn small', onclick: () => { G.mods.apps.setWaypoint(t.target.x, t.target.z, t.target.name || 'Objective'); api.refresh(); } }, '📍 Set waypoint') : null) : null;
    root.append(el('div', { class: `tip-row ${t.state}` }, el('span', { class: 'tip-ico' }, ico), el('div', {}, el('div', { class: 'tip-txt' }, t.text), acts)));
  }
  if (list.length && done === list.length) root.append(el('p', { class: 'fine' }, 'You have seen it all. The city is yours.'));
}
