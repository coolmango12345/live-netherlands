// The track record: how late each train number ended its trip, one character a day, newest last.
// 0 to w are minutes late (w: 32 or more), x is cancelled or cut short.
import {trainTrips, serviceTime} from './parse.js';
export const DAYS = 30, EVERY = 600;                // days kept, and seconds between looks
const HOUR = 3600;

export const lookAt = (buffer, days) => {           // days: {20261225: {2037: '3'}}, filled in place; a later look replaces an earlier one
  trainTrips(buffer, (tr, stops, now) => {
    if (!tr.number || !tr.date) return; const set = c => { (days[tr.date] ??= {})[tr.number] = c; };
    const real = stops.filter(s => s.a && !s.skip), start = tr.time ? serviceTime(tr.date, tr.time) : real[0]?.d ?? 0;
    if (tr.off || real.length < 2) { if (start && start < now && start > now - 2 * HOUR) set('x'); return; }
    if (real[0].d > now || real.at(-1).a < now - HOUR) return;
    set(real.at(-1) !== stops.at(-1) || real[0] !== stops[0] ? 'x' : Math.min(32, Math.max(0, Math.round(real.at(-1).late / 60))).toString(36));
  });
  return days;
};
export const fold = (record, days, today) => {      // moves finished days into the record, oldest first
  for (const d of Object.keys(days).filter(d => d < today).sort()) {
    for (const [n, c] of Object.entries(days[d])) record.trains[n] = ((record.trains[n] ?? '') + c).slice(-DAYS);
    record.first ??= d; record.days++; delete days[d];
  }
  return record;
};
