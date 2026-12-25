// The trip you are on: where you are in it, what comes next, and whether the next ride is still in reach. Nothing here touches the page.
const plan = p => p.at - p.late * 60;               // the time in the timetable
const nearest = (stops, p, time) => { let best = null, off = 600; for (const s of stops) { const d = Math.abs((s[time]?.plan ?? 1e12) - plan(p)); if (s.place === p.place && d < off) { best = s; off = d; } } return best; };

// Puts live times into a ride. stops: every stop of that vehicle today, from watch() in trips.js
export const update = (ride, {stops, gone, live}) => {
  const a = nearest(stops, ride.from, 'leaves'), b = nearest(stops, ride.to, 'comes'); if (!a || !b || stops.indexOf(b) <= stops.indexOf(a)) return ride;
  const put = (p, s, time) => ({...p, at: s[time].at, late: Math.round((s[time].at - s[time].plan) / 60), track: s.track || p.track, moved: s.track ? s.moved : p.moved});
  return {...ride, from: put(ride.from, a, 'leaves'), to: put(ride.to, b, 'comes'), live: live || ride.live, gone: gone || a.gone || b.gone, calls: stops.slice(stops.indexOf(a) + 1, stops.indexOf(b)).filter(s => !s.gone && s.leaves).map(s => ({name: s.name, lon: s.lon, lat: s.lat, place: s.place, track: s.track, late: 0, at: s.leaves.at}))};
};
// The same trip with other rides or new times: walks move along with the rides around them.
export const rebuild = (trip, legs) => {
  const out = legs.map(l => ({...l, from: {...l.from}, to: {...l.to}}));
  out.forEach((l, i) => {
    if (l.kind !== 'walk') return; const took = l.to.at - l.from.at, before = out[i - 1], after = out[i + 1];
    if (before) { l.from.at = before.to.at; l.to.at = l.from.at + took; } else if (after) { l.to.at = after.from.at; l.from.at = l.to.at - took; }
  });
  const rides = out.filter(l => l.kind !== 'walk'); return {...trip, legs: out, rides, start: out[0].from.at, end: out.at(-1).to.at, changes: Math.max(0, rides.length - 1), gone: rides.some(r => r.gone)};
};
// Another way from where ride number n starts: everything before it stays. The new way brings its own walk.
export const reroute = (trip, n, way) => {
  let cut = trip.legs.indexOf(trip.rides[n]); while (cut > 0 && trip.legs[cut - 1].kind === 'walk') cut--; if (!n) cut = 0;
  return rebuild(trip, [...trip.legs.slice(0, cut), ...way.legs]);
};
const walkBetween = (trip, a, b) => trip.legs.slice(trip.legs.indexOf(a) + 1, trip.legs.indexOf(b)).reduce((s, l) => s + l.to.at - l.from.at, 0);
// Where you are at a moment. is: before, walk, wait, ride, last (the walk at the end) or done
export const place = (trip, t) => {
  const {rides, legs} = trip, on = rides.findIndex(r => r.from.at <= t && t < r.to.at && !r.gone), n = on >= 0 ? on + 1 : rides.findIndex(r => r.from.at > t || r.gone && r.to.at > t), next = n < 0 ? null : rides[n] ?? null;
  if (t >= trip.end) return {is: 'done'};
  if (on >= 0) return {is: 'ride', n: on, ride: rides[on], next, left: rides[on].calls.filter(c => c.at > t).length + 1, spare: next && next.from.at - rides[on].to.at - walkBetween(trip, rides[on], next)};
  if (!next) return {is: 'last', walk: legs.at(-1)};
  const walk = legs.find(l => l.kind === 'walk' && l.from.at <= t && t < l.to.at);
  return {is: t < trip.start ? 'before' : walk ? 'walk' : 'wait', n, next, walk: t < trip.start && legs[0].kind === 'walk' ? legs[0] : walk};
};
// The first thing ahead that goes wrong: {is: gone or missed, n: which ride, short: seconds too late}
export const trouble = (trip, t) => {
  for (const [n, r] of trip.rides.entries()) {
    if (r.gone && r.to.at > t) return {is: 'gone', n, ride: r}; if (r.from.at <= t || !n) continue;
    const before = trip.rides[n - 1], short = before.to.at + walkBetween(trip, before, r) - r.from.at; if (short > 0) return {is: 'missed', n, ride: r, short};
  }
  return null;
};
// How long live times stay good enough: a minute near a change, longer when nothing happens soon.
export const patience = (trip, t) => { const next = trip.rides.flatMap(r => [r.from.at, r.to.at]).filter(x => x > t)[0]; return !next ? 600 : next - t < 420 ? 62 : next - t < 3600 ? 150 : 600; };
// Trips someone could be on right now, the latest first. One with more changes that arrives no sooner than another from about the same time is left out.
export const underway = (trips, t, most = 3) => {
  const on = trips.filter(x => x.rides.length && !x.gone && x.rides[0].from.at <= t && x.rides.at(-1).to.at > t), left = x => x.rides[0].from.at;
  return on.filter(x => !on.some(y => y.changes < x.changes && y.end <= x.end && Math.abs(left(y) - left(x)) <= 600)).sort((a, b) => left(b) - left(a) || a.end - b.end).slice(0, most);
};
