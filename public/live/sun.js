// Where the sun stands, and which side of a moving train or bus it shines on. Nothing here touches the page.
const R = Math.PI / 180;
export const sun = (time, lon, lat) => {            // [height above the horizon, direction from north], in degrees; good to about a tenth of a degree
  const d = time / 86400 - 10957.5, g = (357.529 + .98560028 * d) * R, q = 280.459 + .98564736 * d, l = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * R, e = 23.439 * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l)), h = ((280.46061837 + 360.98564736629 * d + lon) * R) - ra, f = lat * R;
  return [Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(h)) / R, ((Math.atan2(-Math.sin(h), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(h)) / R) + 360) % 360];
};
const gap = (a, b) => Math.hypot((b[0] - a[0]) * Math.cos(a[1] * R), b[1] - a[1]);
export const sides = (path, leaves, arrives) => {   // minutes with the sun on the left, on the right, ahead or behind, and below the horizon
  const out = {left: 0, right: 0, ahead: 0, down: 0}, size = path.slice(1).reduce((s, p, i) => s + gap(path[i], p), 0); if (!size) return out;
  let at = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]], len = gap(a, b); if (!len) continue;
    const min = (arrives - leaves) * len / size / 60, [height, from] = sun(leaves + (arrives - leaves) * (at + len / 2) / size, a[0], a[1]); at += len;
    const side = Math.sin((from - Math.atan2((b[0] - a[0]) * Math.cos(a[1] * R), b[1] - a[1]) / R) * R);
    out[height < 1 ? 'down' : Math.abs(side) < .26 ? 'ahead' : side > 0 ? 'right' : 'left'] += min;
  }
  return out;
};
// What the sun does during a ride: {is: left, right, both, ahead, dark or short, ...minutes}. Tunnels are not known.
export const view = ride => {
  const all = (ride.to.at - ride.from.at) / 60; if (all < 3 || ride.path.length < 2) return {is: 'short', all};
  const {left, right, down} = sides(ride.path, ride.from.at, ride.to.at), most = Math.max(left, right), least = Math.min(left, right), o = {all, left, right, most, other: left > right ? 'right' : 'left'};
  return {...o, is: down > all * .7 ? 'dark' : most < Math.min(4, all / 4) ? 'ahead' : least > most * .6 ? 'both' : left > right ? 'left' : 'right'};
};
// One sentence for an opened trip.
export const seat = (ride, cloudy) => {
  const v = view(ride), m = Math.round, under = ride.kind === 'metro' && !/dark|short/.test(v.is) ? ' Only where the metro runs above ground.' : '';
  return {dark: 'Dark for most of this ride, so no sun.', short: 'Too short for the sun side to matter.', ahead: `Mostly ahead of you or behind you${cloudy ? ', but it is cloudy' : ''}.`,
    both: cloudy ? 'Changes sides, but it is cloudy.' : `Changes sides, ${m(v.left)} min on the left and ${m(v.right)} min on the right when you face forwards.`}[v.is]
    ?? (cloudy ? `Would be on the ${v.is}, but it is cloudy.` : `On the ${v.is} for ${m(v.most)} of ${m(v.all)} min when you face forwards. Sit on the ${v.other} for shade.`) + under;
};
// A few words for the list: the longest ride that has a sun side, or why there is none.
export const glance = (rides, cloudy) => {
  const seen = rides.filter(r => !r.gone).map(r => [r, view(r)]).sort((a, b) => b[1].all - a[1].all), top = seen.find(([, v]) => !/dark|short/.test(v.is)); if (!seen.length) return '';
  if (!top) return seen.some(([, v]) => v.is === 'dark') ? 'Dark on the way, no sun' : 'Rides too short for a sun side';
  const [r, v] = top, on = rides.length > 1 ? `${r.line}: ` : '', what = {both: 'sun changes sides', ahead: 'sun ahead or behind'}[v.is] ?? `sun on the ${v.is}`, t = on + (cloudy(r) ? `cloudy, else ${what}` : /left|right/.test(v.is) ? `${what}, sit ${v.other} for shade` : what);
  return t[0].toUpperCase() + t.slice(1);
};
