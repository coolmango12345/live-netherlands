// What counts as effort and how much: [key, name, unit, start, most, step]. One point is a minute of walking in ordinary weather.
export const GROUPS = [
  ['Always counted', [
    ['walk', 'Walking', 'a minute', 1, 3, .1], ['change', 'Each change', '', 6, 20, 1], ['wait', 'Waiting', 'a minute', .5, 2, .1], ['rush', 'Change to a train in under 4 min', '', 3, 20, 1],
    ['weather', 'Weather outside', '%', 100, 200, 10], ['risk', 'Trains that often fail', '%', 100, 200, 10]]],
  ['Extra, off until you raise them', [
    ['far', 'Walking on after 10 min in one go', 'a minute', 0, 3, .1], ['dark', 'Walking in the dark', 'a minute', 0, 3, .1], ['sit', 'Time in a vehicle', 'a minute', 0, 1, .05], ['bus', 'Time in a bus', 'a minute', 0, 1, .05],
    ['peak', 'Each ride in rush hour', '', 0, 20, 1], ['odd', 'Leaving before 7:00 or arriving after 23:00', '', 0, 30, 1], ['bags', 'Heavy bags, on walks and changes', '%', 0, 200, 10]]],
  ['Levels', [['low', 'Low effort up to', '', 18, 60, 1], ['medium', 'Medium effort up to', '', 36, 120, 1]]],
];
const all = GROUPS.flatMap(g => g[1]);
export const START = Object.fromEntries(all.map(([k, , , v]) => [k, v])), weights = {...START};
export const setWeights = (own = {}) => { for (const [k, , , v, most] of all) { const n = own?.[k]; weights[k] = typeof n === 'number' && n >= 0 && n <= most ? n : v; } };
