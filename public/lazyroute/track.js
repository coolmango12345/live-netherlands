// Where a train is: finds the track between two stations and the point on it at a given moment.
const KX = Math.cos(52.2 * Math.PI / 180), dist = (a, b) => Math.hypot((a[0] - b[0]) * KX, a[1] - b[1]);

export const network = ({stations, track}) => {
  const links = {}, found = new Map();
  for (const [key, flat] of Object.entries(track)) {
    const [a, b] = key.split('-'), line = []; for (let i = 0; i < flat.length; i += 2) line.push([flat[i] / 1e4, flat[i + 1] / 1e4]);
    let size = 0; for (let i = 1; i < line.length; i++) size += dist(line[i], line[i - 1]);
    (links[a] ??= []).push([b, size, line]); (links[b] ??= []).push([a, size, line.toReversed()]);
  }
  const place = c => stations[c]?.slice(1);
  const search = (a, b) => {                       // shortest way over known track, if it is not a silly detour
    const straight = dist(place(a), place(b)), best = {[a]: 0}, back = {}, open = new Set([a]), done = new Set();
    while (open.size) {
      let c; for (const o of open) if (c === undefined || best[o] < best[c]) c = o;
      if (c === b) { const way = []; for (let n = b; n !== a; n = back[n][0]) way.unshift(back[n][1]); return way.flatMap((l, i) => i ? l.slice(1) : l); }
      open.delete(c); done.add(c); if (best[c] > straight * 1.7 + .03) break;
      for (const [n, size, line] of links[c] ?? []) if (!done.has(n) && !(best[n] <= best[c] + size)) { best[n] = best[c] + size; back[n] = [c, line]; open.add(n); }
    }
    return [place(a), place(b)];
  };
  const between = (a, b) => { const k = a + '-' + b; if (!found.has(k)) found.set(k, search(a, b)); return found.get(k); };

  // stops as the server sends them: [station, arrives, leaves, track] or just a station that the train passes
  const path = stops => {
    const legs = []; let from = null, via = [];
    for (const s of stops) {
      if (typeof s === 'string') { if (links[s] && place(s)) via.push(s); continue; }
      if (!place(s[0])) continue;                  // abroad without a known position
      if (from) {
        const codes = [from[0], ...via, s[0]].filter((c, i, l) => c !== l[i - 1]), line = codes.slice(1).flatMap((c, i) => i ? between(codes[i], c).slice(1) : between(codes[i], c));
        const at = [0]; for (let i = 1; i < line.length; i++) at.push(at[i - 1] + dist(line[i], line[i - 1]));
        legs.push({leaves: from[2], arrives: s[1], line, at});
      }
      from = s; via = [];
    }
    return legs;
  };
  const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const find = q => {                              // stations by name, for the trip planner
    const w = plain(q); if (w.length < 2) return [];
    return Object.values(stations).filter(([n, lon, lat]) => lon > 3.3 && lon < 7.3 && lat > 50.7 && lat < 53.6 && (plain(n).startsWith(w) || plain(n).includes(' ' + w))).sort((a, b) => plain(b[0]).startsWith(w) - plain(a[0]).startsWith(w) || a[0].length - b[0].length).slice(0, 3);
  };
  const all = () => Object.values(stations).filter(([, lon, lat]) => lon > 3.3 && lon < 7.3 && lat > 50.7 && lat < 53.6).map(([name, lon, lat]) => ({name, lon, lat}));
  return {find, all, place, path, line: (a, b) => place(a) && place(b) ? between(a, b) : null, name: c => stations[c]?.[0] ?? c};
};

const ease = (p, secs) => {                        // speeds up after a station and brakes before the next, about 45 seconds each
  const r = Math.min(.5, 45 / Math.max(90, secs)), v = 1 / (1 - r);
  return p < r ? v * p * p / (2 * r) : p > 1 - r ? 1 - v * (1 - p) ** 2 / (2 * r) : v * (p - r / 2);
};
export const position = (legs, t) => {             // t in the same seconds as the stops; returns [lon, lat, heading in radians, moving]
  let leg = legs[0]; for (const l of legs) if (t >= l.leaves) leg = l;
  if (!leg) return null;
  const p = Math.min(1, Math.max(0, (t - leg.leaves) / Math.max(1, leg.arrives - leg.leaves))), {line, at} = leg, d = ease(p, leg.arrives - leg.leaves) * at.at(-1);
  let i = 1; while (i < line.length - 1 && at[i] < d) i++;
  const a = line[i - 1], b = line[i] ?? a, k = at[i] > at[i - 1] ? Math.min(1, (d - at[i - 1]) / (at[i] - at[i - 1])) : 0;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, Math.atan2(b[1] - a[1], (b[0] - a[0]) * KX), p > 0 && p < 1];
};
