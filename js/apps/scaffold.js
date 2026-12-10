// Scaffold app: the Foundation nightclub's streaming service. Pick a channel; "Music for SFO" is the default city bed.
import { G, el } from '../core.js';
import { ai } from '../ai.js';
import { CHANNELS, DEFAULT_CHANNEL, setChannel, setVolume, skip, nowPlaying, keyName } from '../music/scaffold.js';

let poll = null;

const GROOVE_LABELS = { 'nu-jazz': 'nu-jazz', fusion80s: '80s fusion', modal: 'modal', waltz: 'jazz waltz' };
const LEAD_LABELS = { flugel: 'flugelhorn', vibes: 'vibes', flute: 'flute', rhodes: 'Rhodes' };
const DIVISION_KINDS = { vocal: 'Vocals (device voice)', solo: 'Guitar & drum solos', instrumental: 'Instrumental' };
const SECTION_LABELS = { intro: 'Intro', verse: 'Verse', pre: 'Pre-chorus', chorus: 'Chorus', bridge: 'Bridge', solo: 'Guitar solo', drums: 'Drum solo', outro: 'Outro' };

function divisionMeta(s, t) {
  if (s.phase === 'talk') return 'DJ break · ✨ AI-written · Device voices';
  const kind = t.kind === 'instrumental' ? `Instrumental, ${t.lead} lead` : DIVISION_KINDS[t.kind];
  return `${keyName(t.key)} · ${kind} · ${t.bpm} BPM · ${t.ai ? '✨ AI-written' : 'generated live'}`;
}

function trackMeta(ch, t) {
  if (ch.engine === 'chamber') return `${keyName(t.key)} minor · Chamber concerto · ${t.bpm} BPM`;
  if (ch.engine === 'jazz') return `${keyName(t.key, true)} ${t.form === 'blues' ? 'blues' : t.form === 'minor' ? 'minor' : 'major'} · ${t.bpm} BPM`;
  if (ch.engine === 'portland') return `${keyName(t.key, true)} ${GROOVE_LABELS[t.groove] || 'modern'} · ${LEAD_LABELS[t.lead] || 'keys'} · ${t.bpm} BPM`;
  if (ch.engine === 'newark') return `${keyName(t.key, true)} minor · ${t.beat.label} · ${t.beat.source} · ${t.bpm} BPM`;
  if (ch.engine === 'detroit') return `${keyName(t.key)} minor · ${t.spec.label} · ${t.spec.bass} bass · ${t.bpm} BPM`;
  if (t.mix) return `${keyName(t.key)} minor · ${t.mix.label} · ${t.bpm} BPM`;
  return `${keyName(t.key)} ${ch.engine === 'rock' ? 'major' : 'minor'} · ${t.bpm} BPM`;
}

export function renderScaffold(root, api) {
  injectCss(); closeScaffold();
  const now = nowPlaying(), ch = now.channel, isDefault = ch.id === DEFAULT_CHANNEL, isLiterature = ch.id === 'literature', isDivision = ch.id === 'division', isTalk = ch.id === 'pipeline' || isLiterature;

  const art = el('div', { class: 'sc-art' }, ch.icon);
  const title = el('div', { class: 'sc-title' }), artist = el('div', { class: 'sc-artist' }), meta = el('div', { class: 'sc-meta' });
  const bars = [0, 1, 2, 3, 4, 5].map(() => el('i'));
  const eq = el('div', { class: 'sc-eq' + (isDefault ? ' idle' : '') }, bars);
  const prog = el('i'), progWrap = el('div', { class: 'sc-prog' }, prog);
  const status = el('div', { class: 'sc-status' });
  const card = el('div', { class: 'sc-now', style: `--c:${ch.color}` },
    el('div', { class: 'row', style: 'gap:12px;align-items:center' }, art, el('div', { style: 'flex:1;min-width:0' }, title, artist, meta), eq),
    isDefault ? null : progWrap, status);
  root.append(
    el('div', { class: 'row sp' }, el('h3', { style: 'margin:4px 0;color:#c9b3ff' }, '🎧 Scaffold'), el('span', { class: 'tag', style: 'background:#2b1a63' }, 'from Foundation')),
    card);
  const transcript = el('div', { class: 'card', role: 'status', style: 'font-size:13px;line-height:1.5' });
  if (isTalk) root.append(transcript, el('p', { class: 'fine' }, isLiterature
    ? 'Original excerpts, about five minutes each; 50 episodes repeat. Narration and dialogue use device voices with varied pitch and pace. Optional AI hosts follow the reading, then 45 seconds of New Orleans Depot jazz. Next skips an episode or interlude and retries blocked speech.'
    : 'Device speech voices, not AI-generated audio. Distinct voices depend on your device; otherwise pitch and pace distinguish the hosts. Next retries speech if blocked.'));
  if (isDivision) root.append(transcript, el('p', { class: 'fine' },
    'Every song is synthesized live: a third with device-voice vocals (spoken, not sung), a third built around guitar and drum solos, a third with a guitar or keys melody. When AI is available it writes songs and lyrics, and Duke & Raven talk between every song or two; offline it is just the music. Next skips a song or DJ break.'));

  const read = el('a', { class: 'btn small', target: '_blank', rel: 'noopener noreferrer', hidden: true }, 'Read');
  const controls = el('div', { class: 'row', style: 'gap:10px;margin:8px 0 4px' });
  const vol = el('input', { type: 'range', min: 0, max: 100, step: 1, value: Math.round(now.volume * 100), 'aria-label': 'Channel volume', style: 'flex:1' });
  vol.addEventListener('input', () => setVolume(vol.value / 100));
  if (!isDefault) {
    controls.append(el('span', { class: 'fine', style: 'margin:0' }, '🔈'), vol, el('button', { class: 'btn small', onclick: () => { skip(); tick(); } }, '⏭ Next'));
    if (isLiterature) controls.append(read);
    root.append(controls);
  }

  root.append(el('h4', { style: 'margin:12px 0 4px;color:var(--amber)' }, 'Channels'));
  for (const c of CHANNELS) {
    const on = c.id === ch.id;
    root.append(el('button', { class: 'sc-ch' + (on ? ' on' : ''), style: `--c:${c.color}`, onclick: () => { if (!on) { setChannel(c.id); api.refresh(); } } },
      el('span', { class: 'sc-ico' }, c.icon),
      el('span', { style: 'flex:1;text-align:left;min-width:0' }, el('b', {}, c.name), el('span', { class: 'sc-genre' }, c.genre), el('span', { class: 'fine', style: 'display:block;margin:2px 0 0' }, c.blurb)),
      on ? el('span', { class: 'tag' }, '▶ On') : null));
  }
  root.append(el('p', { class: 'fine' }, ai.available
    ? '✨ AI writes music arrangements, Division Street songs and DJ breaks, and optional Pipeline and Classic Literature host commentary.'
    : 'Offline mode: music generates locally; talk stations read their sources without AI commentary, and Division Street plays without DJs.'));

  let n = 0;
  function tick() {
    const s = nowPlaying(), t = s.track;
    n++;
    if (isDefault) { title.textContent = ch.name; artist.textContent = ch.genre; meta.textContent = 'The city\u2019s own bed. Nothing else is playing.'; }
    else if (t) { title.textContent = t.title; artist.textContent = t.artist; meta.textContent = isLiterature
      ? `Episode ${t.episode}/${t.total} · ${s.phase === 'interlude' ? '45-second jazz interlude' : s.phase === 'discussion' ? 'AI literary discussion · Device voices' : 'Dramatic reading · Device voices'}`
      : isDivision ? divisionMeta(s, t)
      : isTalk ? `${t.ai ? 'AI commentary' : 'Factual bulletin'} · Device voices` : `${trackMeta(ch, t)} · ${t.ai ? '✨ AI-written' : 'generated live'}`; prog.style.width = `${Math.round(s.progress * 100)}%`; }
    else { title.textContent = 'Tuning in…'; artist.textContent = ch.name; meta.textContent = ''; }
    const a = G.audio;
    status.textContent = s.clubActive && !isDefault ? '🎶 Foundation is live nearby, so Scaffold is paused.' : s.held && !isDefault ? '🎹 Studio session in progress, so Scaffold is paused.' : a && a.muted ? '🔇 Game sound is muted.' : a && !a.ready ? 'Tap anywhere to enable sound.' : '';
    if (isTalk) {
      transcript.textContent = s.line ? `${s.host} - ${s.line.source}: ${s.line.text}` : isLiterature
        ? s.phase === 'interlude' ? `Music from New Orleans Depot. ${s.discussionStatus || 'The next classic follows shortly.'}` : 'Preparing the next classic…'
        : 'Preparing the next local bulletin…';
      if (isLiterature) {
        read.hidden = !t?.source;
        if (t?.source) { read.href = t.source; read.title = `Read ${t.artist} on Project Gutenberg`; }
        else read.removeAttribute('href');
      }
      if (s.error) status.textContent = s.error;
      else if (!status.textContent && G.paused) status.textContent = 'Broadcast paused with the game.';
      else if (!status.textContent && s.volume === 0) status.textContent = 'Channel volume is zero.';
      else if (!status.textContent && s.preparing) status.textContent = isLiterature ? 'Preparing literary host discussion…' : 'Checking the local feeds…';
      else if (!status.textContent && isLiterature && s.discussionStatus) status.textContent = s.discussionStatus;
      bars.forEach((e, i) => { e.style.height = `${s.speaking ? 25 + 65 * Math.abs(Math.sin(n * 0.5 + i)) : 14}%`; });
    }
    if (isDivision) {
      transcript.textContent = s.phase === 'talk'
        ? s.line ? `${s.host}: ${s.line.text}` : 'Duke & Raven are on the mic…'
        : s.line ? `🎤 ${s.line.text}` : s.section ? `${SECTION_LABELS[s.section] || s.section}${s.talkNext ? ' · Duke & Raven are up after this one' : ''}` : 'Counting in…';
      if (s.error) status.textContent = s.error;
      else if (!status.textContent && G.paused) status.textContent = 'Broadcast paused with the game.';
      else if (!status.textContent && s.volume === 0) status.textContent = 'Channel volume is zero.';
      else if (!status.textContent && s.notice) status.textContent = s.notice;
      if (s.phase === 'talk') bars.forEach((e, i) => { e.style.height = `${s.speaking ? 25 + 65 * Math.abs(Math.sin(n * 0.5 + i)) : 14}%`; });
    }
    if (!isDefault && s.level) {
      const l = Math.min(1, s.level.all * 2.4), b = Math.min(1, s.level.bass * 1.6);
      bars.forEach((e, i) => { e.style.height = `${14 + 86 * Math.min(1, (i % 2 ? l : b) * (0.55 + 0.45 * Math.abs(Math.sin(n * 0.5 + i * 1.3))))}%`; });
    }
  }
  tick();
  if (!isDefault) poll = setInterval(tick, 120);
}

export function closeScaffold() { if (poll) { clearInterval(poll); poll = null; } }

function injectCss() {
  if (document.getElementById('scaffold-css')) return;
  const s = document.createElement('style'); s.id = 'scaffold-css';
  s.textContent = `
.sc-now{border-radius:16px;padding:12px;background:linear-gradient(150deg,var(--c),#120a26 80%);border:1px solid rgba(255,255,255,.18);box-shadow:0 6px 20px rgba(0,0,0,.4)}
.sc-art{width:62px;height:62px;border-radius:14px;display:grid;place-items:center;font-size:32px;background:rgba(0,0,0,.28);box-shadow:inset 0 0 0 1px rgba(255,255,255,.2)}
.sc-title{font-weight:800;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sc-artist{font-size:13px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sc-meta{font-size:11px;opacity:.65;margin-top:2px}
.sc-eq{display:flex;align-items:flex-end;gap:3px;height:34px;width:40px}
.sc-eq i{flex:1;background:#fff;opacity:.85;border-radius:2px;height:14%;transition:height .12s}
.sc-eq.idle i{animation:sc-idle 2.4s ease-in-out infinite}
.sc-eq.idle i:nth-child(2n){animation-delay:-.8s}.sc-eq.idle i:nth-child(3n){animation-delay:-1.5s}
@keyframes sc-idle{0%,100%{height:18%}50%{height:46%}}
.sc-prog{height:4px;background:rgba(255,255,255,.2);border-radius:3px;margin-top:10px;overflow:hidden}
.sc-prog i{display:block;height:100%;width:0;background:#fff;border-radius:3px;transition:width .3s linear}
.sc-status{font-size:11px;opacity:.8;min-height:14px;margin-top:6px}
.sc-ch{display:flex;align-items:center;gap:10px;width:100%;margin:6px 0;padding:10px;border-radius:14px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:inherit;text-align:left}
.sc-ch:hover{background:rgba(255,255,255,.12)}
.sc-ch.on{border-color:var(--c);box-shadow:0 0 0 1px var(--c),0 0 14px color-mix(in srgb,var(--c) 45%,transparent)}
.sc-ico{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;font-size:22px;background:var(--c)}
.sc-genre{margin-left:8px;font-size:11px;opacity:.7}`;
  document.head.append(s);
}
