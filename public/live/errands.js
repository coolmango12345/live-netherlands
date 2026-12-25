// Works out the best order for a list of stops, and the fairest place to meet. Nothing here touches the page.
import {heavier, slower, changing} from './weights.js';
const PACE = 75, DETOUR = 1.3, NEAR = 1200;        // walking meters a minute, how much longer streets are than a straight line, and how far a stop may be from the door
export const meters = (a, b) => Math.hypot((a.lon - b.lon) * 111320 * Math.cos((a.lat + b.lat) * Math.PI / 360), (a.lat - b.lat) * 111200);
const effortOf = (walk, rides, heavy) => (walk * heavy + changing(rides - 1)) * heavier();

// From one place, with everything it can reach, to another: {min, effort}. An estimate that ignores waiting; the real trip is planned afterwards.
export const guess = (from, to, reached, heavy = 1) => {
  const apart = meters(from, to), foot = apart * DETOUR / PACE * slower(); let best = {min: foot, effort: effortOf(foot, 0, heavy), walk: true};
  for (const s of reached) {
    if (Math.abs(s.lat - to.lat) > .012) continue; const m = meters(s, to); if (m > NEAR) continue;
    const walk = m * DETOUR / PACE * slower(), o = {min: s.min + walk, effort: effortOf(5 + walk, s.rides, heavy)}; if (o.effort + o.min / 4 < best.effort + best.min / 4) best = o;
  }
  return best.walk && foot > 45 ? {min: 60 + apart / 600, effort: 40, lost: true} : best;      // nothing known goes there in time
};
export const costOf = (g, by) => by === 'time' ? g.min + g.effort / 100 : g.effort + g.min / 4;

// Exact: tries every order, sharing the work between orders that end alike. costs[i][j] from stop i to j, 0 is the start. Returns the order of 1..n.
export const bestOrder = (costs, round) => {
  const n = costs.length - 1, all = 2 ** n, best = Array.from({length: all}, () => new Float64Array(n).fill(Infinity)), back = Array.from({length: all}, () => new Int8Array(n).fill(-1));
  for (let i = 0; i < n; i++) best[1 << i][i] = costs[0][i + 1];
  for (let set = 1; set < all; set++) for (let i = 0; i < n; i++) if (best[set][i] < Infinity) for (let j = 0; j < n; j++) {
    if (set >> j & 1) continue; const c = best[set][i] + costs[i + 1][j + 1], next = set | 1 << j; if (c < best[next][j]) { best[next][j] = c; back[next][j] = i; }
  }
  let end = 0; for (let i = 1; i < n; i++) if (best[all - 1][i] + (round ? costs[i + 1][0] : 0) < best[all - 1][end] + (round ? costs[end + 1][0] : 0)) end = i;
  const order = []; for (let set = all - 1, i = end; i >= 0;) { order.unshift(i + 1); const b = back[set][i]; set ^= 1 << i; i = b; }
  return order;
};
export const total = (order, table, round) => [0, ...order, ...round ? [0] : []].reduce((s, b, i, l) => i ? s + table[l[i - 1]][b] : 0, 0);

// For people too far apart to compare everything they reach: the big stations that lie best between them.
const HUBS = ['Utrecht Centraal', 'Amersfoort Centraal', 'Zwolle', 'Arnhem Centraal', "'s-Hertogenbosch", 'Rotterdam Centraal', 'Amsterdam Centraal', 'Eindhoven Centraal', 'Deventer', 'Breda', 'Groningen', 'Leeuwarden', 'Roermond', 'Almere Centrum', 'Hengelo', 'Roosendaal'];
export const between = (stations, people, most = 3) => stations.filter(s => HUBS.includes(s.name)).map(s => { const d = people.map(p => meters(p, s)); return {...s, burden: Math.max(...d) + .3 * d.reduce((a, b) => a + b, 0) / d.length}; }).sort((a, b) => a.burden - b.burden).slice(0, most);

// Stations that everyone reaches, the smallest burden for the one who has it worst first. reached: a list a person.
export const fairest = (stations, reached, most = 3) => {
  const list = stations.map(s => {
    const each = reached.map(r => { let best = null; for (const p of r) if (Math.abs(p.lat - s.lat) < .004 && meters(p, s) < 350) { const c = changing(p.rides - 1) + p.min / 4; if (best === null || c < best) best = c; } return best; });
    return each.includes(null) ? null : {...s, burden: Math.max(...each) + .3 * each.reduce((a, b) => a + b, 0) / each.length};
  }).filter(Boolean).sort((a, b) => a.burden - b.burden), out = [];
  for (const s of list) if (out.length < most && out.every(o => meters(o, s) > 2500)) out.push(s);
  return out;
};
