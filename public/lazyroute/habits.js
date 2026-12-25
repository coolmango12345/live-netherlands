// What the track record says about the trains in a trip.
const known = new Map();
export const learn = async trips => {
  const ask = [...new Set(trips.flatMap(t => t.rides.map(r => r.number)).filter(n => n && !known.has(n)))].slice(0, 80);
  if (ask.length) try {
    const r = await fetch(`/lazyroute/data/record.json?trains=${ask}`, {signal: AbortSignal.timeout(6000)}); if (!r.ok) throw new Error(r.status);
    const {trains} = await r.json(); for (const n of ask) known.set(n, trains[n] ?? '');
  } catch { return; }                               // no record is no reason to hold up a trip
  for (const t of trips) t.risk = t.rides.reduce((s, r) => s + risk(known.get(r.number) ?? ''), 0);
};
const tally = h => ({days: h.length, off: h.split('x').length - 1, fine: [...h].filter(c => /[0-4]/.test(c)).length});
export const risk = h => { const {days, off, fine} = tally(h); return days < 5 ? 0 : 10 * (days - fine + off) / days; };      // up to 20 minutes of effort for a train that never runs
export const habit = (ride, h = known.get(ride.number) ?? '') => {
  const {days, off, fine} = tally(h); if (days < 3) return '';
  return `Track record: at its last stop within 5 min of plan on ${fine} of the last ${days} days it was due${off ? `, cancelled or cut short on ${off}` : ''}.`;
};
