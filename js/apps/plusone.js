// Plus One: the party app. Lists tonight's parties you've heard about (invite, word of mouth, flyer or walk-in) and what
// happened at recent ones. The data comes from js/parties.js; nothing shows up until someone tells you about a party.
import { G, el, clockStr } from '../core.js';

const HOW = { invite: (n) => `📩 ${n} texted you an invite`, word: (n) => `🗣️ ${n} mentioned it`, flyer: () => '📰 Saw a flyer', 'walk-in': () => '🚪 You walked in' };
const SIZE = { cozy: 'Cozy', lively: 'Lively', packed: 'Packed' };

export function renderPlusOne(root) {
  const P = G.mods.parties;
  root.append(el('h3', { style: 'margin:4px 0 2px' }, '🎉 Plus One'),
    el('p', { class: 'fine', style: 'margin:0 0 8px' }, 'Parties you\'ve heard about. Friends text invites, acquaintances spread the word, flyers go up around town. Fridays and Saturdays are your best bet.'));
  if (!P) { root.append(el('p', { class: 'fine' }, 'The party scene is still waking up.')); return; }
  const list = P.listing();
  root.append(el('h4', { style: 'margin:10px 0 4px;color:var(--amber)' }, `Tonight · ${P.weekday(G.clock.day)}`));
  if (!list.length) root.append(el('p', { class: 'fine' }, 'Nothing on your radar yet. Save some numbers, chat with locals, keep an eye on the News for flyers.'));
  for (const x of list) {
    const { p, theme } = x;
    const when = x.live ? (x.attended ? 'Happening now · you were here' : 'Happening now') : `${clockStr(19)} – ${clockStr(3)} · starts in ${Math.max(1, Math.round(x.startsIn))}h`;
    root.append(el('div', { class: 'card', style: 'margin:5px 0' },
      el('div', { class: 'row sp' }, el('b', {}, p.themeName), el('span', { class: 'tag' }, x.live ? 'LIVE' : SIZE[p.size] || p.size)),
      el('div', { class: 'fine', style: 'margin:3px 0' }, `${x.venue}${p.private ? ' (private)' : ''} · ${when}`),
      theme.blurb ? el('div', { class: 'fine', style: 'margin:3px 0;opacity:.85' }, theme.blurb) : null,
      el('div', { class: 'fine', style: 'margin:3px 0' }, (HOW[x.how.how] || HOW.flyer)(x.how.from ? P.fromName(x.how.from) : '')),
      x.friends.length ? el('div', { class: 'fine', style: 'margin:3px 0' }, `👥 People you know: ${x.friends.join(', ')}`) : null,
      el('div', { class: 'fine', style: 'margin:3px 0;opacity:.8' }, [p.music ? '🎵 music' : null, p.bar ? '🍹 bar' : null, p.art ? '🖼 art' : null].filter(Boolean).join(' · ')),
      x.b && x.b.door && G.mods.apps?.setWaypoint ? el('button', { class: 'btn small', style: 'margin-top:5px', onclick: () => G.mods.apps.setWaypoint(x.b.door.x, x.b.door.z, x.venue) }, '📍 Set waypoint') : null));
  }
  const hist = P.history().filter(h => h.known || h.attended).slice(0, 8);
  root.append(el('h4', { style: 'margin:14px 0 4px;color:var(--amber)' }, 'Recently'));
  if (!hist.length) root.append(el('p', { class: 'fine' }, 'No party stories yet.'));
  for (const h of hist) {
    root.append(el('div', { class: 'card', style: 'margin:5px 0' },
      el('div', { class: 'row sp' }, el('b', {}, h.theme), el('span', { class: 'tag' }, h.attended ? 'You went' : `${P.weekday(h.day)}`)),
      el('div', { class: 'fine', style: 'margin:3px 0' }, `${h.name} · ${h.guests} guests`),
      ...h.incidents.map(t => el('div', { class: 'fine', style: 'margin:3px 0 0;opacity:.85' }, '• ' + t))));
  }
}
