// What counts as effort and how much: [key, name, unit, standard, most, step]. One point is a minute of walking in ordinary weather.
export const GROUPS = [
  ['Walking', [
    ['walk', 'Walking', 'a minute', 1, 3, .1], ['far', 'Extra after 10 min in one go', 'a minute', .5, 3, .1], ['dark', 'Extra in the dark', 'a minute', .3, 3, .1], ['weather', 'Weather outside', '%', 100, 200, 10], ['bags', 'Extra with heavy bags, on walks and changes', '%', 50, 200, 10]]],
  ['Changing and waiting', [
    ['change1', 'First change', '', 5, 30, 1], ['change2', 'Second change', '', 8, 30, 1], ['change3', 'Each change after that', '', 12, 30, 1], ['tight', 'Change to a train in under 4 min', '', 4, 30, 1], ['rush', 'Change to a train in under 2 min', '', 8, 30, 1],
    ['wait', 'Waiting in a station', 'a minute', .5, 3, .1], ['stop', 'Waiting at a bus, tram or ferry stop', 'a minute', 1, 3, .1]]],
  ['The ride and the hour', [
    ['sit', 'Time in a vehicle', 'a minute', .05, 1, .05], ['bus', 'Extra in a bus', 'a minute', 0, 1, .05], ['peak', 'Each train ride in rush hour', '', 3, 20, 1], ['odd', 'Leaving before 7:00 or arriving after 23:00', '', 4, 30, 1], ['risk', 'Trains that often fail', '%', 100, 200, 10]]],
  ['Levels', [['low', 'Low effort up to', '', 20, 60, 1], ['medium', 'Medium effort up to', '', 40, 120, 1]]],
];
const all = GROUPS.flatMap(g => g[1]);
export const START = Object.fromEntries(all.map(([k, , , v]) => [k, v])), weights = {...START};
export const setWeights = (own = {}) => { for (const [k, , , v, most] of all) { const n = own?.[k]; weights[k] = typeof n === 'number' && n >= 0 && n <= most ? n : v; } };

export const load = {bags: false};                  // ticked for the trips being planned now, never kept
export const slower = () => load.bags ? 4 / 3 : 1;  // walking takes a third longer with them, 0.9 instead of 1.2 meters a second
export const heavier = (w = weights) => load.bags ? 1 + w.bags / 100 : 1;
export const changing = (n, w = weights) => (n > 0 ? w.change1 : 0) + (n > 1 ? w.change2 : 0) + w.change3 * Math.max(0, n - 2);
