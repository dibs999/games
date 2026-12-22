// Tests für die Markierung und das Tippen im Kreuzworträtsel: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { generatePuzzle, makeRandom, DIFFICULTY_KEYS } from '../crossword/logic.js';
import { newGame, puzzleOf, wordDone, setLetter } from '../crossword/data.js';
import { WORDS } from '../crossword/words.js';
import { enterWord, firstCursor, neighborWord, tapCell, typeLetter, eraseBack, moveCursor, wordAt, TRAIL_MS } from '../crossword/cursor.js';

const indexOf = (answer) => WORDS.findIndex(([word]) => word === answer);

// WASSER senkrecht, PLATZ waagerecht über das A von WASSER.
//   . . W . .
//   P L A T Z
//   . . S . .
//   . . S . .
//   . . E . .
//   . . R . .
function crossGame() {
  const game = newGame({ w: 5, h: 6, difficulty: 'easy', words: [[indexOf('WASSER'), 0, 2, 1], [indexOf('PLATZ'), 1, 0, 0]] }, 't');
  assert.ok(puzzleOf(game));
  return game;
}
const wordOf = (game, answer) => puzzleOf(game).words.find((w) => w.answer === answer);
const read = (game, word) => word.cells.map((i) => game.entries[i]).join('');

// Tippt eine Folge ohne Pause. Ergebnis: letzte Markierung und die Arten der Eingaben.
function typeAll(game, cursor, text, options = {}) {
  const kinds = [];
  for (const letter of text) {
    const result = typeLetter(game, cursor, letter, options);
    cursor = result.cursor;
    kinds.push(result.kind);
  }
  return { cursor, kinds };
}

for (const showErrors of [true, false]) {
  test(`Kreuzendes Wort ganz ausschreiben oder auslassen, beides ergibt PLATZ (Fehleranzeige ${showErrors ? 'an' : 'aus'})`, () => {
    for (const typed of ['PLATZ', 'PLTZ']) {
      const game = crossGame();
      typeAll(game, enterWord(game, wordOf(game, 'WASSER')), 'WASSER', { showErrors });
      typeAll(game, enterWord(game, wordOf(game, 'PLATZ'), { showErrors }), typed, { showErrors });
      assert.equal(read(game, wordOf(game, 'PLATZ')), 'PLATZ', typed);
      assert.equal(game.mistakes, 0);
      assert.equal(game.status, 'won');
    }
  });
}

test('Doppelte Buchstaben: das erste S von WASSER steht schon da', () => {
  for (const typed of ['WASSER', 'WASER']) {
    const game = crossGame();
    const word = wordOf(game, 'WASSER');
    setLetter(game, word.cells[2], 'S');
    typeAll(game, enterWord(game, word), typed);
    assert.equal(read(game, word), 'WASSER', typed);
  }
});

test('Falscher Buchstabe im Weg: Wer das Wort mitschreibt, ersetzt ihn', () => {
  const game = crossGame();
  const word = wordOf(game, 'PLATZ');
  setLetter(game, word.cells[0], 'P');
  setLetter(game, word.cells[1], 'X');
  typeAll(game, enterWord(game, word), 'PLATZ');
  assert.equal(read(game, word), 'PLATZ');
});

test('Zufällige Rätsel: Jedes Wort in beliebiger Reihenfolge ganz getippt löst das Rätsel ohne Fehler', () => {
  for (const level of DIFFICULTY_KEYS) {
    for (let seed = 1; seed <= 6; seed++) {
      const random = makeRandom(seed * 97);
      const game = newGame(generatePuzzle(level, random), 't');
      const words = [...puzzleOf(game).words].sort(() => random() - 0.5);
      for (const word of words) {
        if (wordDone(game, word)) continue;
        const { kinds } = typeAll(game, enterWord(game, word), word.answer);
        assert.ok(!kinds.includes('blocked'));
        assert.equal(read(game, word), word.answer);
      }
      assert.equal(game.status, 'won');
      assert.equal(game.mistakes, 0);
    }
  }
});

// Alle Wörter vieler Rätsel, je mit zufällig vorhandenen Buchstaben oder zufälligen Fehlern.
function eachWord(run) {
  for (const level of DIFFICULTY_KEYS) {
    for (let seed = 1; seed <= 8; seed++) {
      const random = makeRandom(seed * 31 + 7);
      const puzzle = generatePuzzle(level, random);
      const count = puzzleOf(newGame(puzzle, 't')).words.length;
      for (let k = 0; k < count; k++) {
        const game = newGame(puzzle, 't');
        run(game, puzzleOf(game).words[k], random);
      }
    }
  }
}

test('Vorhandene Buchstaben in jedem Muster: mitschreiben und auslassen ergeben beide das richtige Wort', () => {
  eachWord((base, word, random) => {
    for (const cell of word.cells) if (random() < 0.45) setLetter(base, cell, puzzleOf(base).solution[cell]);
    if (wordDone(base, word)) return;
    const missing = word.cells.map((i, k) => (base.entries[i] === '.' ? word.answer[k] : '')).join('');
    const pattern = read(base, word);
    for (const [typed, showErrors] of [[word.answer, true], [missing, true], [word.answer, false]]) {
      const game = { ...base };
      typeAll(game, enterWord(game, word, { showErrors }), typed, { showErrors });
      assert.equal(read(game, word), word.answer, `${pattern}, getippt ${typed}, Fehleranzeige ${showErrors}`);
      assert.equal(game.mistakes, 0);
    }
  });
});

test('Ein falscher Buchstabe im vollen Wort: verbessern oder neu tippen, beides ohne Folgefehler', () => {
  eachWord((base, word, random) => {
    const k = Math.floor(random() * word.len);
    const wrong = word.answer[k] === 'E' ? 'N' : 'E';
    const { cursor } = typeAll(base, enterWord(base, word), word.answer.slice(0, k) + wrong + word.answer.slice(k + 1));
    assert.equal(base.mistakes, 1);
    assert.equal(cursor.cell, word.cells[k]);
    for (const typed of [word.answer[k], word.answer]) {
      const game = { ...base };
      typeAll(game, cursor, typed);
      assert.equal(read(game, word), word.answer, `${word.answer}: ${typed} nach ${wrong} an Stelle ${k + 1}`);
      assert.equal(game.mistakes, 1);
    }
  });
});

test('Zufällige Rätsel: am Stück durchtippen, die Markierung springt von selbst weiter', () => {
  for (const level of DIFFICULTY_KEYS) {
    const game = newGame(generatePuzzle(level, makeRandom(5)), 't');
    let cursor = firstCursor(game);
    for (let n = 0; n < 400 && game.status === 'playing'; n++) {
      const letter = puzzleOf(game).solution[cursor.cell];
      ({ cursor } = typeLetter(game, cursor, letter, { sinceLast: TRAIL_MS + 1 }));
    }
    assert.equal(game.status, 'won', level);
    assert.equal(game.mistakes, 0);
  }
});

test('Volles, falsches Wort: Markierung geht auf das falsche Feld, richtige kreuzende Wörter bleiben fest', () => {
  const game = crossGame();
  typeAll(game, enterWord(game, wordOf(game, 'WASSER')), 'WASSER');
  const platz = wordOf(game, 'PLATZ');
  let result = null;
  let cursor = enterWord(game, platz);
  for (const letter of 'PRATZ') {
    result = typeLetter(game, cursor, letter);
    cursor = result.cursor;
  }
  assert.deepEqual(result.failed, [platz]);
  assert.equal(cursor.cell, platz.cells[1]);
  assert.equal(game.mistakes, 1);
  ({ cursor } = typeLetter(game, cursor, 'L'));
  assert.equal(game.status, 'won');
});

test('Volles, falsches Wort: ganz neu tippen klappt genauso wie nur verbessern', () => {
  for (const [first, again] of [['PRATZ', 'PLATZ'], ['PRATZ', 'L'], ['PLXYZ', 'PLATZ'], ['PLXYZ', 'AT'], ['XYATZ', 'PLATZ'], ['LATZE', 'PLATZ']]) {
    const game = crossGame();
    const word = wordOf(game, 'PLATZ');
    const { cursor } = typeAll(game, enterWord(game, word), first);
    const before = game.mistakes;
    typeAll(game, cursor, again);
    assert.equal(read(game, word), 'PLATZ', `${first}, dann ${again}`);
    assert.equal(game.mistakes, before, 'keine Folgefehler');
  }
});

test('Rücktaste löscht keine Buchstaben fertiger Wörter und führt ins vorige Wort zurück', () => {
  const game = crossGame();
  const platz = wordOf(game, 'PLATZ');
  const wasser = wordOf(game, 'WASSER');
  typeAll(game, enterWord(game, wasser), 'WASSER');
  let { cursor } = typeAll(game, enterWord(game, platz), 'PLT');
  for (let n = 0; n < 5; n++) ({ cursor } = eraseBack(game, cursor));
  assert.equal(read(game, platz), '..A..');
  assert.equal(cursor.cell, platz.cells[0]);

  const other = crossGame();
  const back = enterWord(other, wordOf(other, 'PLATZ'), { from: wordOf(other, 'WASSER') });
  assert.equal(eraseBack(other, back).cursor.cell, wasser.cells[5]);
});

test('Antippen: dasselbe Feld dreht die Richtung, feste Felder führen zur ersten Lücke des offenen Wortes', () => {
  const game = crossGame();
  const wasser = wordOf(game, 'WASSER');
  const platz = wordOf(game, 'PLATZ');
  const crossing = platz.cells[2];
  let cursor = tapCell(game, enterWord(game, platz), crossing);
  assert.equal(wordAt(game, cursor), platz);
  cursor = tapCell(game, cursor, crossing);
  assert.equal(wordAt(game, cursor), wasser);
  typeAll(game, enterWord(game, wasser), 'WASSER');
  cursor = tapCell(game, enterWord(game, wasser), crossing);
  assert.equal(wordAt(game, cursor), platz);
  assert.equal(cursor.cell, platz.cells[0]);
});

test('Ohne Fehleranzeige verrät nichts, ob ein Wort stimmt', () => {
  const game = crossGame();
  const options = { showErrors: false };
  const platz = wordOf(game, 'PLATZ');
  let result = null;
  let cursor = enterWord(game, platz, options);
  for (const letter of 'PRUNK') {
    result = typeLetter(game, cursor, letter, options);
    cursor = result.cursor;
  }
  assert.deepEqual(result.failed, []);
  assert.deepEqual(result.completed, [platz]);
  assert.equal(wordAt(game, cursor), wordOf(game, 'WASSER'), 'weiter wie nach einem richtigen Wort');
  // Und ein richtiges Wort lässt sich genauso ändern wie ein falsches.
  const right = crossGame();
  typeAll(right, enterWord(right, wordOf(right, 'PLATZ'), options), 'PLATZ', options);
  const tapped = tapCell(right, null, wordOf(right, 'PLATZ').cells[1], options);
  assert.equal(typeLetter(right, tapped, 'X', options).kind, 'set');
});

test('Nächstes Wort: erst waagerecht, dann senkrecht, fertige werden übersprungen', () => {
  const game = newGame(generatePuzzle('medium', makeRandom(3)), 't');
  const { across, down } = puzzleOf(game);
  const order = [...across, ...down];
  order.forEach((word, k) => assert.equal(neighborWord(game, word, 1), order[(k + 1) % order.length]));
  assert.equal(neighborWord(game, order[0], -1), order.at(-1));
  typeAll(game, enterWord(game, order[1]), order[1].answer);
  assert.equal(neighborWord(game, order[0], 1), order.slice(2).find((w) => !wordDone(game, w)));
});

test('Pfeiltasten: quer zum Wort dreht zuerst die Richtung, dann geht es weiter', () => {
  const game = crossGame();
  const platz = wordOf(game, 'PLATZ');
  let cursor = tapCell(game, null, platz.cells[2]);
  cursor = moveCursor(game, cursor, 0, 1);
  assert.equal(cursor.cell, platz.cells[2]);
  assert.equal(wordAt(game, cursor), wordOf(game, 'WASSER'));
  cursor = moveCursor(game, cursor, 0, 1);
  assert.equal(cursor.cell, wordOf(game, 'WASSER').cells[2]);
});
