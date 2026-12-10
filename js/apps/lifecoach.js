// Life Coach app: a compact overview of goals, milestones, records, friendships, apps, and unlocks.
import { G, el, money } from '../core.js';
import { contactList } from './messages.js';
import { closePhone } from '../phoneshell.js';

function section(root, title) {
  root.append(el('h4', { style: 'margin:12px 0 3px;color:var(--amber)' }, title));
}

function row(label, value, detail) {
  return el('div', { class: 'card', style: 'margin:4px 0' },
    el('div', { class: 'row sp' }, el('b', {}, label), el('span', { class: 'tag' }, value)),
    detail ? el('div', { class: 'fine', style: 'margin:3px 0 0' }, detail) : null);
}

function bestTime(t) {
  if (!t) return '—';
  return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
}

export function renderLifeCoach(root) {
  const state = G.state, stats = state.stats || {}, flags = state.flags || {};
  root.append(
    el('h3', { style: 'margin:4px 0;color:var(--lime)' }, '🌱 Life Coach'),
    el('p', { class: 'fine', style: 'margin:0 0 8px' }, 'A little perspective on where you are and what to try next.'));

  const summary = el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:6px' });
  summary.append(
    row('Cash', money(state.player.money || 0)),
    row('Points', String(Math.round(stats.points || 0))),
    row('Day', String(G.clock.day)),
    row('People met', String(stats.npcsMet || 0)));
  root.append(summary);

  section(root, 'Goals');
  const tips = G.mods.story?.tips?.() || [];
  if (!tips.length) root.append(el('p', { class: 'fine' }, 'Your goal list will appear after the city finishes waking up.'));
  for (const tip of tips) {
    const card = el('div', { class: 'card tip-row ' + tip.state, style: 'margin:4px 0;align-items:center' });
    card.append(
      el('span', { class: 'tip-ico' }, tip.state === 'done' ? '✔' : tip.state === 'now' ? '➤' : '○'),
      el('div', { style: 'flex:1' },
        el('div', { class: 'tip-txt' }, tip.text),
        tip.state === 'now' && (tip.hidden || (tip.target && G.mods.apps?.setWaypoint))
          ? el('div', { class: 'row', style: 'gap:6px;margin-top:6px;flex-wrap:wrap' },
            tip.hidden ? el('button', { class: 'btn small', onclick: () => { G.mods.story.showTip(); closePhone(); } }, 'Show on screen') : null,
            tip.target && G.mods.apps?.setWaypoint ? el('button', { class: 'btn small', onclick: () => G.mods.apps.setWaypoint(tip.target.x, tip.target.z, tip.target.name || 'Current goal', { source: 'story:' + tip.id }) }, '📍 Set waypoint') : null)
          : null));
    root.append(card);
  }

  section(root, 'Completed events');
  const completed = tips.filter(t => t.state === 'done').length;
  const events = [
    ['First race', !!flags.races_firstRaceDone],
    ['Polo Derby', !!flags.races_firstHorseRaceDone],
    ['Cracker installed', !!flags.crackerOwned],
    ['Bloopy installed', !!flags.bloopyOwned],
    ['Closed a Bloopy Labs deal', (flags.startup_deals || 0) > 0],
    ['Bloopy Labs stakeout', !!flags.bloopyTaggers?.done],
    ['Daphne’s collie delivery', flags.collieJob === 'done'],
    ['Foundation friend', !!flags.club_friend],
    ['Read White Fang', !!flags.items_readWhiteFang],
    ['Dog walks', (stats.dogsWalked || 0) > 0],
  ].filter(([, done]) => done);
  root.append(el('p', { class: 'fine', style: 'margin:0 0 5px' }, `${completed}/${tips.length || 0} story goals · ${events.length} other milestones`));
  if (!events.length) root.append(row('Next milestone', 'Open', 'Finish a race, read a book, walk a shelter dog, or make a memorable DJ set.'));
  else for (const [name] of events) root.append(row(name, 'Complete'));

  section(root, 'Personal bests');
  const races = G.mods.races?.list?.() || [];
  for (const race of races) {
    const rs = flags.races || {};
    const runs = rs.done?.[race.id] || 0;
    root.append(row(race.name, race.best ? bestTime(race.best) : 'Not raced', `${race.won || 0} win${race.won === 1 ? '' : 's'} · ${runs} completed run${runs === 1 ? '' : 's'}`));
  }
  root.append(
    row('Foundation crowd', flags.club_best ? `${flags.club_best}%` : 'No set yet', `${flags.club_sets || 0} completed set${flags.club_sets === 1 ? '' : 's'}`),
    row('Distance travelled', `${((stats.distance || 0) / 1000).toFixed(1)} km`));

  section(root, 'Friendships');
  const contacts = contactList().filter(c => !c.sys && !c.blocked);
  root.append(row('Numbers saved', String(contacts.length), contacts.length ? contacts.map(c => c.name).join(' · ') : 'Talk with locals and keep an eye out for a number-swap offer.'));
  if (flags.club_friend) root.append(row('DJ Halogen & DJ Marigold', 'Friends', 'Foundation guest list access · no cover charge'));

  section(root, 'Apps and unlocks');
  const unlocks = [
    ['Life Coach', true, 'Goals and progress'],
    ['Cracker', !!flags.crackerOwned, 'Profile scanner from Fillmore Circuits'],
    ['Bloopy', !!flags.bloopyOwned, 'AI assistant: plug into LENNY at Bloopy Labs (South of Market)'],
    ['Hot Rod rental', !!flags.races_hotRodUnlocked, 'Accept Dex’s Marina Sprint challenge'],
    ['Horse rental', !!flags.races_firstHorseRaceDone, 'Finish the Polo Derby'],
    ['Foundation guest list', !!flags.club_friend, 'Perform a crowd-pleasing DJ set'],
  ];
  for (const [name, unlocked, detail] of unlocks) root.append(row(name, unlocked ? 'Unlocked' : 'Locked', detail));
}
