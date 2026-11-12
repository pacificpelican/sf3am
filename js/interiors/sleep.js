// Shared sleeping logic (apartment bed, hotel room, tent): choose how long, fade, advance the clock, autosave.
import { G, bus, clockStr } from '../core.js';
import { fade, toast, say } from '../ui.js';

export function hoursUntil(target) { let d = target - G.clock.hour; if (d <= 0.05) d += 24; return d; }

/** Fades out, skips time, bumps stats, optionally saves. Resolves when the fade-in has finished. */
export async function sleepFor(hours, o = {}) {
  const P = G.player;
  P.lock && P.lock('sleep');
  bus.emit('player:sleep:start', { hours, where: o.where });
  await fade(() => {
    const wasNight = G.clock.isNight() || hours >= 5;
    G.advanceTime(hours);
    if (wasNight) G.state.stats.nightsSlept = (G.state.stats.nightsSlept || 0) + 1;
    if (o.onSleep) o.onSleep();
    bus.emit('player:slept', { hours, where: o.where });
  }, 900);
  P.unlock && P.unlock();
  const c = G.clock;
  toast(hours >= 5 ? `Good morning! Day ${c.day}, ${clockStr(c.hour)}.` : `You wake up refreshed. It's ${clockStr(c.hour)}.`);
  if (o.save !== false && G.actions && G.actions.save) G.actions.save(true);
  if (o.after) o.after();
}

/** Dialogue-style chooser: sleep until morning or nap. */
export function sleepMenu(o = {}) {
  const title = o.title || 'Bed';
  const morning = hoursUntil(7);
  say(title, o.text || `It's ${clockStr(G.clock.hour)}. How long do you want to rest?`, {
    portrait: o.portrait || '😴', tag: o.tag || 'Sleep',
    choices: [
      { label: `Sleep until morning (7 AM)`, fn: () => sleepFor(morning, o) },
      { label: 'Nap for 2 hours', fn: () => sleepFor(2, o) },
      ...(o.extra || []),
      { label: 'Not now' },
    ],
  });
}
