export function acceptRaceChallenge(flags, id) {
  if (id !== 'marina_sprint') return;
  flags.races_dexAccepted = true;
  flags.races_hotRodUnlocked = true;
}

export function reconcileRaceUnlocks(flags) {
  if (!flags || typeof flags !== 'object') return flags;
  const races = flags.races;
  const done = races && typeof races.done === 'object' ? races.done : {};
  const won = races && typeof races.won === 'object' ? races.won : {};
  const completed = id => (done[id] || 0) > 0 || (won[id] || 0) > 0;

  if (Object.keys({ ...done, ...won }).some(id => completed(id))) {
    flags.races_firstRaceDone = true;
  }
  if (completed('marina_sprint')) acceptRaceChallenge(flags, 'marina_sprint');
  // Keep the rental earned under the old finish-any-race rule, without claiming Dex was the host.
  if ((flags.story?.goalsVersion || 1) < 6 && flags.races_firstRaceDone) flags.races_hotRodUnlocked = true;
  if (completed('polo_derby')) flags.races_firstHorseRaceDone = true;
  return flags;
}

export function raceReward(def, priorWins = 0) {
  const multiplier = priorWins > 0 ? 0.4 : 1;
  return {
    money: Math.round((def.reward?.money || 0) * multiplier),
    points: Math.round((def.reward?.points || 0) * multiplier),
  };
}
