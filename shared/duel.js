// Duelle: Zwei Profile spielen dasselbe Rätsel, das bessere Ergebnis gewinnt. Ohne DOM, in Node testbar.
//
// Jeder schreibt nur in sein eigenes Profil (Abschnitt "duels": Kennung → Eintrag). Wer herausfordert, legt einen
// Eintrag mit "to" an, der andere antwortet mit "from" und demselben Schlüssel. Erst beide Profile zusammen ergeben
// das Duell (duelsFor). So braucht es keine eigene Tabelle, und niemand überschreibt den Spielstand eines anderen.
//
// Eintrag: { game, level, to | from, at, r?, no? }   r: Ergebnis (siehe unten), no: abgelehnt
// Ergebnis: { ok, ms, m } Rätsel (m: Fehler), { ok, g, ms } Wordle (g: Versuche), { ok, s } Suika (s: Punkte)
//
// Das Rätsel selbst folgt allein aus der Kennung (duelRandom) und wird deshalb nicht gespeichert.

import { makeRandom, hashString } from './random.js';

export const DUEL_GAMES = {
  wordle: { name: 'Wordle', levels: false },
  sudoku: { name: 'Sudoku', levels: true },
  crossword: { name: 'Kreuzworträtsel', levels: true },
  numbers: { name: 'Zahlenjagd', levels: true },
  suika: { name: 'Tier-Suika', levels: false },
};
export const LEVEL_KEYS = ['easy', 'medium', 'hard'];

export const PENALTY_MS = 30_000; // so viel Zeit kostet ein Fehler (auch ein Tipp)
export const MAX_DUELS = 20; // mehr werden nicht aufgehoben, damit das Profil klein bleibt
const DAY = 86_400_000;
const EXPIRES = 14 * DAY; // so lange kann man eine Herausforderung annehmen
const DECLINED_SHOWN = 3 * DAY;

export function duelRandom(id) {
  return makeRandom(hashString(`duell-${id}`));
}

// ---------- Speichern im Profil ----------

const count = (value) => (Number(value) > 0 ? Math.round(Number(value)) : 0);

function normalizeResult(r) {
  if (!r || typeof r !== 'object') return null;
  const result = { ok: Boolean(r.ok) };
  for (const key of ['ms', 'm', 'g', 's']) if (r[key] != null) result[key] = count(r[key]);
  return result;
}

function normalizeEntry(entry) {
  if (!entry || typeof entry !== 'object' || !Object.hasOwn(DUEL_GAMES, entry.game)) return null;
  const side = typeof entry.to === 'string' ? 'to' : typeof entry.from === 'string' ? 'from' : null;
  if (!side || !(Number(entry.at) > 0)) return null;
  const level = DUEL_GAMES[entry.game].levels ? (LEVEL_KEYS.includes(entry.level) ? entry.level : null) : '';
  if (level === null) return null;
  const clean = { game: entry.game, level, [side]: entry[side], at: Math.round(Number(entry.at)) };
  const r = normalizeResult(entry.r);
  if (r) clean.r = r;
  if (entry.no) clean.no = true;
  return clean;
}

// Prüft alle Einträge und behält nur die neuesten.
export function normalizeDuels(duels) {
  if (!duels || typeof duels !== 'object' || Array.isArray(duels)) return {};
  return Object.fromEntries(
    Object.entries(duels)
      .map(([id, entry]) => [id, normalizeEntry(entry)])
      .filter(([, entry]) => entry)
      .sort((a, b) => b[1].at - a[1].at || (a[0] < b[0] ? -1 : 1))
      .slice(0, MAX_DUELS),
  );
}

// Zwei Stände desselben Profils: alle Duelle aus beiden, ein Eintrag mit Ergebnis (oder Absage) geht vor.
export function mergeDuels(a, b) {
  const merged = { ...normalizeDuels(a) };
  for (const [id, entry] of Object.entries(normalizeDuels(b))) {
    const other = merged[id];
    if (!other || (!other.r && (entry.r || entry.no))) merged[id] = entry;
  }
  return normalizeDuels(merged);
}

// ---------- Herausfordern, antworten ----------

export function challenge(data, { game, level, to }, now = Date.now(), random = Math.random) {
  const id = Math.floor(random() * 2 ** 40).toString(36);
  data.duels = normalizeDuels({ ...data.duels, [id]: { game, level, to, at: now } });
  return id;
}

function answer(data, duel, extra) {
  const side = duel.incoming ? { from: duel.opponent.id } : { to: duel.opponent.id };
  data.duels = normalizeDuels({ ...data.duels, [duel.id]: { game: duel.game, level: duel.level, ...side, at: duel.at, ...extra } });
}

export const recordDuel = (data, duel, result) => answer(data, duel, { r: result });
export const declineDuel = (data, duel) => answer(data, duel, { no: true });

// ---------- Vergleichen ----------

// Zeit samt Aufschlag für Fehler.
export const duelTime = (r) => (r.ms || 0) + (r.m || 0) * PENALTY_MS;

// Größer als 0: a ist besser, kleiner: b, 0: unentschieden.
export function compareResults(game, a, b) {
  if (a.ok !== b.ok) return a.ok ? 1 : -1;
  if (game === 'suika') return (a.s || 0) - (b.s || 0);
  if (!a.ok) return 0;
  if (game === 'wordle' && a.g !== b.g) return b.g - a.g;
  // Auf die Sekunde genau, so wie es angezeigt wird.
  return Math.floor(duelTime(b) / 1000) - Math.floor(duelTime(a) / 1000);
}

// ---------- Alle Duelle eines Profils ----------

// profiles: alle Profile. Ergebnis, neueste zuerst:
//   { id, game, level, at, incoming, opponent: { id, name }, mine, theirs, state, outcome }
// state: 'open' ich bin dran, 'waiting' der andere ist dran, 'done' beide fertig, 'declined' abgelehnt
export function duelsFor(profiles, meId, now = Date.now()) {
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));
  const me = byId.get(meId);
  if (!me) return [];
  const list = [];
  const add = (id, entry, incoming, opponent) => {
    if (!opponent || opponent.id === meId) return;
    const own = me.data.duels?.[id];
    const other = opponent.data.duels?.[id];
    const mine = own?.r || null;
    const theirs = other?.r || null;
    const declined = Boolean(own?.no || other?.no);
    let state = mine ? 'waiting' : 'open';
    if (mine && theirs) state = 'done';
    else if (declined) state = 'declined';
    if (state !== 'done' && now - entry.at > EXPIRES) return;
    if (state === 'declined' && (own?.no || now - entry.at > DECLINED_SHOWN)) return;
    const order = state === 'done' ? compareResults(entry.game, mine, theirs) : 0;
    const outcome = state !== 'done' ? null : order > 0 ? 'won' : order < 0 ? 'lost' : 'draw';
    const { game, level, at } = entry;
    list.push({ id, game, level, at, incoming, opponent: { id: opponent.id, name: opponent.name }, mine, theirs, state, outcome });
  };
  for (const [id, entry] of Object.entries(me.data.duels || {})) {
    if (entry.to) add(id, entry, false, byId.get(entry.to));
    // Die Herausforderung selbst steht beim anderen; ist sie dort schon gelöscht, zählt der eigene Eintrag.
    else if (!byId.get(entry.from)?.data.duels?.[id]) add(id, entry, true, byId.get(entry.from));
  }
  for (const profile of profiles) {
    if (profile.id === meId) continue;
    for (const [id, entry] of Object.entries(profile.data.duels || {})) if (entry.to === meId) add(id, entry, true, profile);
  }
  return list.sort((a, b) => b.at - a.at);
}

// Stand gegen ein Profil über die aufgehobenen Duelle: { won, lost, draw }.
export function scoreAgainst(duels, opponentId) {
  const score = { won: 0, lost: 0, draw: 0 };
  for (const duel of duels) if (duel.opponent.id === opponentId && duel.outcome) score[duel.outcome] += 1;
  return score;
}

// ---------- Texte ----------

const LEVEL_TEXT = { easy: 'leicht', medium: 'mittel', hard: 'schwer' };

export function duelTitle({ game, level }) {
  return `${DUEL_GAMES[game].name}${level ? `, ${LEVEL_TEXT[level]}` : ''}`;
}

function clock(ms) {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function resultText(game, r) {
  if (!r) return 'noch nicht gespielt';
  if (game === 'suika') return `${(r.s || 0).toLocaleString('de-DE')} Punkte`;
  if (!r.ok) return 'nicht geschafft';
  if (game === 'wordle') return `${r.g} ${r.g === 1 ? 'Versuch' : 'Versuche'} in ${clock(r.ms || 0)}`;
  return r.m ? `${clock(duelTime(r))} mit ${r.m} Fehler${r.m === 1 ? '' : 'n'}` : clock(r.ms || 0);
}
