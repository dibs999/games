// Tests für die Duelle zwischen Profilen: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_DUELS,
  challenge,
  compareResults,
  declineDuel,
  duelRandom,
  duelsFor,
  mergeDuels,
  normalizeDuels,
  recordDuel,
  resultText,
  scoreAgainst,
} from '../shared/duel.js';
import { emptyProfileData, mergeProfileData, normalizeProfileData } from '../shared/profile.js';
import { generatePuzzle as crosswordPuzzle } from '../crossword/logic.js';
import { generatePuzzle as sudokuPuzzle } from '../sudoku/logic.js';
import { generateTask } from '../numbers/logic.js';

const NOW = Date.UTC(2026, 11, 22, 12);
const DAY = 86_400_000;
const player = (id) => ({ id, name: id.toUpperCase(), data: emptyProfileData() });
const find = (profiles, me, id, now = NOW) => duelsFor(profiles, me, now).find((duel) => duel.id === id);

test('Ablauf: herausfordern, beide spielen, Ergebnis auf beiden Seiten', () => {
  const [mia, tom] = [player('mia'), player('tom')];
  const all = [mia, tom];
  const id = challenge(mia.data, { game: 'sudoku', level: 'medium', to: 'tom' }, NOW);
  assert.equal(find(all, 'mia', id).state, 'open');
  assert.equal(find(all, 'tom', id).state, 'open');
  assert.equal(find(all, 'tom', id).incoming, true);
  assert.equal(find(all, 'tom', id).opponent.name, 'MIA');

  recordDuel(mia.data, find(all, 'mia', id), { ok: true, ms: 252_000, m: 0 });
  assert.equal(find(all, 'mia', id).state, 'waiting');
  assert.equal(find(all, 'tom', id).state, 'open');
  assert.equal(resultText('sudoku', find(all, 'tom', id).theirs), '4:12');

  recordDuel(tom.data, find(all, 'tom', id), { ok: true, ms: 230_000, m: 1 });
  assert.equal(find(all, 'mia', id).outcome, 'won', '3:50 plus 30 Sekunden für den Fehler');
  assert.equal(find(all, 'tom', id).outcome, 'lost');
  assert.deepEqual(scoreAgainst(duelsFor(all, 'mia', NOW), 'tom'), { won: 1, lost: 0, draw: 0 });
  assert.equal(duelsFor(all, 'mia', NOW).length, 1, 'nur einmal in der Liste');
  assert.equal(duelsFor(all, 'tom', NOW).length, 1);
});

test('Ablehnen: Der Gegner sieht es, die Herausforderung verschwindet', () => {
  const [mia, tom] = [player('mia'), player('tom')];
  const id = challenge(mia.data, { game: 'wordle', level: '', to: 'tom' }, NOW);
  declineDuel(tom.data, find([mia, tom], 'tom', id));
  assert.equal(find([mia, tom], 'tom', id), undefined);
  assert.equal(find([mia, tom], 'mia', id).state, 'declined');
});

test('Unbeteiligte sehen nichts, alte offene Duelle laufen ab, fertige bleiben', () => {
  const all = [player('mia'), player('tom'), player('eva')];
  const [mia, tom] = all;
  const id = challenge(mia.data, { game: 'suika', level: '', to: 'tom' }, NOW);
  assert.equal(duelsFor(all, 'eva', NOW).length, 0);
  assert.equal(find(all, 'tom', id, NOW + 15 * DAY), undefined);
  recordDuel(mia.data, find(all, 'mia', id), { ok: true, s: 900 });
  recordDuel(tom.data, find(all, 'tom', id), { ok: true, s: 1200 });
  assert.equal(find(all, 'tom', id, NOW + 15 * DAY).outcome, 'won');
});

test('Wer gewinnt: gelöst vor nicht gelöst, dann je nach Spiel', () => {
  const better = (game, a, b) => {
    assert.ok(compareResults(game, a, b) > 0, game);
    assert.ok(compareResults(game, b, a) < 0, game);
  };
  better('sudoku', { ok: true, ms: 900_000 }, { ok: false, ms: 10 });
  better('crossword', { ok: true, ms: 100_000, m: 0 }, { ok: true, ms: 80_000, m: 1 });
  better('wordle', { ok: true, g: 3, ms: 90_000 }, { ok: true, g: 4, ms: 5_000 });
  better('wordle', { ok: true, g: 4, ms: 5_000 }, { ok: true, g: 4, ms: 90_000 });
  better('suika', { ok: true, s: 11 }, { ok: true, s: 10 });
  assert.equal(compareResults('numbers', { ok: true, ms: 5_100 }, { ok: true, ms: 5_900 }), 0, 'gleiche angezeigte Zeit');
  assert.equal(compareResults('wordle', { ok: false }, { ok: false }), 0);
});

test('Beide bekommen aus der Kennung dasselbe Rätsel, andere Kennungen ein anderes', () => {
  for (const make of [sudokuPuzzle, crosswordPuzzle, generateTask]) {
    assert.deepEqual(make('easy', duelRandom('abc')), make('easy', duelRandom('abc')));
    assert.notDeepEqual(make('easy', duelRandom('abc')), make('easy', duelRandom('abd')));
  }
});

test('Speichern: ungültige Einträge fallen weg, höchstens 20, ein Ergebnis geht beim Zusammenführen nie verloren', () => {
  const entry = { game: 'sudoku', level: 'easy', to: 'tom', at: NOW };
  const bad = { a: null, b: { ...entry, game: 'schach' }, c: { ...entry, level: 'xx' }, d: { ...entry, to: 5 }, e: { ...entry, at: 'x' } };
  assert.deepEqual(normalizeDuels({ ...bad, ok: entry }), { ok: entry });
  assert.deepEqual(normalizeDuels('x'), {});
  const many = Object.fromEntries(Array.from({ length: 30 }, (_, k) => [`d${k}`, { ...entry, at: NOW + k }]));
  const kept = Object.keys(normalizeDuels(many));
  assert.equal(kept.length, MAX_DUELS);
  assert.ok(kept.includes('d29') && !kept.includes('d0'));

  const played = { ...entry, r: { ok: true, ms: 5, m: 0 } };
  assert.deepEqual(mergeDuels({ x: entry }, { x: played }).x, played);
  assert.deepEqual(mergeDuels({ x: played }, { x: entry }).x, played);
  const [remote, local] = [emptyProfileData(), emptyProfileData()];
  remote.duels = { x: played };
  local.duels = { y: entry };
  assert.deepEqual(Object.keys(mergeProfileData(remote, local).duels).sort(), ['x', 'y']);
  assert.deepEqual(normalizeProfileData({}).duels, {}, 'ältere Profile');
  // Ein Profil darf in der Datenbank höchstens 20 KB groß sein.
  assert.ok(JSON.stringify(normalizeDuels(many)).length < 4000);
});
