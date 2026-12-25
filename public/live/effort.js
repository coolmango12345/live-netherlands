// How tiring a trip is, and what to do when one of its rides is cancelled. Nothing here touches the page.
// Effort is counted in minutes of walking. Sitting in a vehicle costs nothing.
const CHANGE = 6, WAIT = .5, RUSH = 3, MIN = 60;
export const LEVELS = ['Low effort', 'Medium effort', 'High effort'], LATE = 60 * MIN;

export const effort = trip => {
  const walk = trip.legs.filter(l => l.kind === 'walk').reduce((s, l) => s + l.to.at - l.from.at, 0) / MIN; let wait = 0, rush = 0;
  trip.rides.slice(1).forEach((r, i) => {
    const from = trip.rides[i], between = trip.legs.slice(trip.legs.indexOf(from) + 1, trip.legs.indexOf(r)).reduce((s, l) => s + l.to.at - l.from.at, 0), gap = r.from.at - from.to.at;
    wait += Math.max(0, gap - between) / MIN; if (r.kind === 'train' && gap < 4 * MIN) rush++;
  });
  const points = walk + CHANGE * trip.changes + WAIT * wait + RUSH * rush;
  return {points, level: points <= 18 ? 0 : points <= 36 ? 1 : 2, walk: Math.round(walk), wait: Math.round(wait), rush};
};

// Easiest first, or fastest first. Ten minutes later counts as one minute of walking; for the fastest, a change has to save more than five minutes.
export const order = (trips, by, arrive) => {
  const first = Math.min(...trips.map(t => t.end)), last = Math.max(...trips.map(t => t.start)), lost = t => (arrive ? last - t.start : t.end - first) / MIN;
  const cost = t => (t.risk ?? 0) + (by === 'time' ? lost(t) + 5 * t.changes + t.effort.points / 100 : t.effort.points + lost(t) / 10);
  return trips.toSorted((a, b) => a.gone - b.gone || cost(a) - cost(b));
};
export const near = (trips, arrive) => { const go = trips.filter(t => !t.gone), first = Math.min(...go.map(t => t.end)), last = Math.max(...go.map(t => t.start)); return go.filter(t => (arrive ? last - t.start : t.end - first) <= 90 * MIN); };      // a backup is no reason to travel hours later
export const same = t => t.rides.map(r => `${r.id}@${r.from.name}`).join('|') || 'walk';

const meters = (a, b) => Math.hypot((a.lon - b.lon) * 68500, (a.lat - b.lat) * 111200);
const reach = (a, b) => { if (a.place && a.place === b.place) return 2 * MIN; const m = meters(a, b); return m < 350 ? 2 * MIN + m : null; };      // seconds to get from one stop to another nearby, at one meter a second

// The way that arrives first when this ride does not go. You are at its stop at departure time, and can join any other known trip there or close by.
export const backup = (trip, ride, pool) => {
  let best = null; const goal = trip.end;
  for (const t of pool) t.rides.forEach((r, i) => {
    if (t.rides.slice(i).some(x => x.id === ride.id || x.gone)) return;
    for (const p of [r.from, ...r.calls]) {
      const needs = reach(ride.from, p); if (needs === null || p.at < ride.from.at + needs || best && (t.end > best.end || t.end === best.end && t.rides.length - i >= best.rides)) continue;
      best = {end: t.end, extra: t.end - goal, at: p.at, stop: p.name, track: p.track, moved: p.place !== ride.from.place, line: r.line, toward: r.toward, rides: t.rides.length - i, then: t.rides.slice(i + 1).map(x => x.line)};
    }
  });
  return best;
};
// limit: a moment the backup must still make, for trips that have to arrive by a set time
export const backups = (trip, pool, limit) => {
  const all = trip.rides.map(r => { const b = backup(trip, r, pool); return b && b.extra <= LATE ? b : null; });
  return {all, sure: !trip.gone && all.every(Boolean), onTime: !trip.gone && all.every(b => b && (!limit || b.end <= limit)), worst: Math.max(0, ...all.map(b => b?.extra ?? 0))};
};
