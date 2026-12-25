// One question to the trip planner: its trips, their effort, and the backups found so far.
import {plan, onward} from './trips.js';
import {effort, outside, order, near, same, backups} from './effort.js';
import {underway} from './follow.js';
import {learn} from './habits.js';
import {forecast, weather} from './weather.js';

export const session = ask => {                    // ask: {from, to, time, arrive}
  const pool = [], tried = new Map(), state = new Map(), limit = ask.arrive ? Date.parse(ask.time) / 1000 : 0, key = r => `${r.id}@${r.from.name}`;
  const me = {ask, trips: [], best: undefined,
    async load(page) {
      const r = await plan({...ask, page}), found = new Map(), got = [page ? null : r.walk, ...r.trips].filter(Boolean); await Promise.all([learn(got), forecast(got.flatMap(outside))]);
      for (const t of got) { t.effort = effort(t, weather); const k = same(t), old = found.get(k); if (!old || t.effort.points < old.effort.points) found.set(k, t); }
      me.trips = [...found.values()]; pool.push(...me.trips.filter(t => t.rides.length)); Object.assign(me, {earlier: r.earlier, later: r.later, far: r.far, at: Date.now() / 1000, best: undefined});
      return me;
    },
    // Trips that left before the first ones found, for someone who is already on one: the latest first.
    async look() {
      if (!me.earlier) return; const r = await plan({...ask, page: me.earlier, light: true}); await Promise.all([learn(r.trips), forecast(r.trips.flatMap(outside))]);
      for (const t of r.trips) t.effort = effort(t, weather); pool.push(...r.trips); me.left = r.trips;
    },
    under: t => { const known = new Set(me.trips.map(same)); return underway((me.left ?? []).filter(x => !known.has(same(x)) && known.add(same(x))), t); },
    weigh: () => { for (const t of [...me.trips, ...me.left ?? []]) t.effort = effort(t, weather); },      // after the weights have changed
    cover: t => backups(t, pool, limit),
    state: r => state.get(key(r)),
    unchecked: t => { const c = me.cover(t); return t.rides.some((r, i) => !c.all[i] && !tried.has(key(r))); },
    // Backups come from the trips already found. Only what is still missing is asked for, a ride at a time.
    seek: t => Promise.all(t.rides.map((r, i) => {
      const k = key(r); if (me.cover(t).all[i] || tried.has(k)) return tried.get(k);
      const p = onward(r.from, ask.to).then(more => { pool.push(...more); state.set(k, 'done'); }, () => { state.set(k, 'failed'); setTimeout(() => tried.delete(k), 20000); });
      state.set(k, 'busy'); tried.set(k, p); return p;
    })),
    sorted: by => order(me.trips, by, ask.arrive),
    async choose(by, level = 2, look = 4) {        // the first trip in order with a backup for every ride
      const all = near(me.sorted(by), ask.arrive), fit = all.filter(t => t.effort.level <= level); let ok = null;
      for (const t of (fit.length ? fit : all).slice(0, look)) { await me.seek(t); const c = me.cover(t); if (c.onTime) return t; if (c.sure) ok ??= t; }
      return ok;
    },
  };
  return me;
};
