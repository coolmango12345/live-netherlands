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
export const seat = ride => {                       // one sentence, or nothing for short, dark or underground rides
  if (ride.kind === 'metro' || ride.path.length < 2 || ride.to.at - ride.from.at < 480) return '';
  const {left, right, down} = sides(ride.path, ride.from.at, ride.to.at), all = (ride.to.at - ride.from.at) / 60; if (down > all * .7) return '';
  const [side, other, most, least] = left > right ? ['left', 'right', left, right] : ['right', 'left', right, left];
  if (most < 4) return 'Facing forwards, the sun is mostly ahead of you or behind you.';
  if (least > most * .6) return `Facing forwards, the sun changes sides: ${Math.round(left)} min on the left and ${Math.round(right)} min on the right.`;
  return `Facing forwards, the sun is on the ${side} for ${Math.round(most)} of ${Math.round(all)} min. Sit on the ${other} for shade.`;
};
