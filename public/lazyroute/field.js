// A box for an address, postcode or station, with suggestions under it.
import {suggest, spots, locate, here, exact, old, DOWN} from './places.js';
import {el, button} from './ui.js';

export const field = (input, box, {say, home, stations, next}) => {
  let turn = 0, timer = 0, options = [];
  const me = {place: null, input};
  const show = list => { options = list; box.replaceChildren(...list.map(o => { const b = button('', o.label ?? o.name, async () => { if (o.get) say('Finding your location'); if (await pick(o)) next?.(me); }); if (o.hint) b.append(el('small', '', o.hint)); return el('li', '', '', b); })); };
  const pick = async o => { clearTimeout(timer); const mine = ++turn; try { const p = o.get ? await o.get() : o.id ? await locate(o) : o; if (mine !== turn) return null; me.set(p); say(o.get ? exact(p) : ''); return p; } catch (e) { if (mine === turn) say(o.get ? e.message : DOWN); return null; } };
  const quick = () => show([home() && {...home(), label: old(home()) ? 'My place, from earlier' : 'My place', hint: home().name}, {name: '', label: 'My current location', get: here}].filter(Boolean));
  const search = async () => {
    const q = input.value, mine = ++turn; if (q.trim().length < 2) { say(''); return quick(); }
    try { const near = stations(q), named = /\d/.test(q) ? null : spots(q).catch(() => []), {found, note} = await suggest(q); let more = await named ?? []; if (!found.length && !named) more = await spots(q).catch(() => []); if (mine !== turn) return;
      const text = q.trim().toLowerCase(), town = found[0]?.name.toLowerCase().split(',')[0] === text, hit = more.filter(m => m.name.toLowerCase().startsWith(text)), rest = more.filter(m => !hit.includes(m)), list = [...near, ...town ? found.slice(0, 1) : [], ...hit, ...town ? found.slice(1) : found, ...rest]; show(list.slice(0, 8)); say(list.length ? note && !more.length && !near.length ? note : '' : note); } catch { if (mine === turn) { show(stations(q)); say(DOWN); } }
  };
  me.set = p => { turn++; clearTimeout(timer); me.place = p; input.value = p?.name ?? ''; me.shut(); };
  me.shut = () => { box.replaceChildren(); options = []; };
  me.settle = async () => { if (me.place) { me.shut(); return me.place; } clearTimeout(timer); await search(); return input.value.trim().length > 1 && options.length ? pick(options[0]) : null; };      // the typed text without a choice: take the first suggestion
  input.oninput = () => { me.place = null; clearTimeout(timer); timer = setTimeout(search, 300); };
  input.onfocus = () => { input.select(); for (const o of document.querySelectorAll('.options')) if (o !== box && o.closest('#trip')) o.replaceChildren(); if (me.place || !input.value) quick(); };
  return me;
};
