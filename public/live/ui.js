// Small helpers that every part of the planner uses.
export const $ = id => document.getElementById(id);
export const el = (tag, cls, text, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids.filter(Boolean)); return e; };
export const button = (cls, text, act) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = act; return b; };
const ZONE = {timeZone: 'Europe/Amsterdam'};
export const clock = t => new Date(t * 1000).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', ...ZONE});
export const day = t => new Date(t * 1000).toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long', ...ZONE});
export const min = s => Math.round(s / 60);
export const long = s => { const m = min(s); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
export const far = m => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`;
export const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
export const store = (k, v) => { try { if (v === undefined) return localStorage.getItem('live-' + k); localStorage.setItem('live-' + k, v); } catch { return null; } };
