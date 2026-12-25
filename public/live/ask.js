// Every question to the trip service goes through here. It refuses requests that come too fast, so they go a few at a time, and a refused one is asked again.
export const pace = {most: 4, gap: 120, waits: [1500, 4000], keep: 60e3};
const line = [], kept = new Map(), sleep = ms => new Promise(r => setTimeout(r, ms)); let busy = 0, next = 0, bad = 0;      // bad: refusals since the last answer
const turn = () => new Promise(go => { line.push(go); step(); });
const step = () => {
  if (!line.length || busy >= pace.most) return; const wait = next - Date.now(); if (wait > 0) { setTimeout(step, wait); return; }
  busy++; next = Date.now() + pace.gap; line.shift()(); step();
};
const once = async (url, ms) => {
  await turn();
  try { const r = await fetch(url, {signal: AbortSignal.timeout(ms)}); if (!r.ok) throw Object.assign(new Error(`status ${r.status}`), {status: r.status}); const answer = await r.json(); bad = 0; return answer; } finally { busy--; step(); }
};
const again = e => e.name !== 'TimeoutError' && (!e.status || e.status === 429 || e.status >= 500);      // a refusal often reaches the page as a failed connection, without a status
const get = async (url, ms) => {
  for (const wait of pace.waits) try { return await once(url, ms); } catch (e) { if (!again(e) || ++bad >= 2 * pace.most) throw e; next = Math.max(next, Date.now() + wait); await sleep(wait); }      // everyone in line waits along
  return once(url, ms);
};
export const ask = (url, ms = 25000) => {           // the same question within a minute gets the same answer
  const old = kept.get(url); if (old && Date.now() - old.at < pace.keep) return old.answer;
  for (const [k, v] of kept) if (Date.now() - v.at >= pace.keep) kept.delete(k);
  const answer = get(url, ms); kept.set(url, {at: Date.now(), answer}); answer.catch(() => kept.delete(url)); return answer;
};
