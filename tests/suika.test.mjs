// Tests für Tier-Suika (Tiere, Physik, Verschmelzen, Tages-Folge, Profil-Abgleich, Serie, Abzeichen): npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { ANIMALS, DROP_MAX_TIER, DOUBLE_WHALE_POINTS, mergePoints } from '../suika/animals.js';
import {
  WORLD_WIDTH,
  WORLD_HEIGHT,
  DANGER_Y,
  DROP_Y,
  OVERFLOW_GRACE,
  clampAimX,
  createWorld,
  dropAnimal,
  serializeBalls,
  restoreBalls,
  stepWorld,
} from '../suika/physics.js';
import {
  dailyTierAt,
  newDailyGame,
  newClassicGame,
  emptySuikaData,
  normalizeSuikaData,
  mergeSuikaData,
  reuseUnchangedSuika,
  syncLiveProgress,
  recordRunFinished,
  dailyRanking,
  highscoreRanking,
  collectionRanking,
  suikaAchievements,
  unlockSuikaAchievements,
  shareSummary,
} from '../suika/data.js';
import { emptyProfileData, normalizeProfileData, mergeProfileData } from '../shared/profile.js';
import { recordDailyWin, currentDayStreak } from '../shared/streak.js';

function advance(world, seconds, dt = 1 / 60) {
  const steps = Math.round(seconds / dt);
  const allMerges = [];
  let gameOver = false;
  for (let i = 0; i < steps; i++) {
    const res = stepWorld(world, dt);
    allMerges.push(...res.merges);
    if (res.gameOver) {
      gameOver = true;
      break;
    }
  }
  return { merges: allMerges, gameOver };
}

test('Tiere: 11 Stufen, wachsende Radien und gültige Punkte', () => {
  assert.equal(ANIMALS.length, 11);
  assert.equal(ANIMALS[0].name, 'Marienkäfer');
  assert.equal(ANIMALS[10].name, 'Wal');
  for (let i = 1; i < ANIMALS.length; i++) {
    assert.ok(ANIMALS[i].radius > ANIMALS[i - 1].radius, `Radius steigt bei Stufe ${i}`);
    assert.ok(ANIMALS[i].points > ANIMALS[i - 1].points, `Punkte steigen bei Stufe ${i}`);
  }
  assert.equal(mergePoints(0), 1);
  assert.equal(mergePoints(9), 55);
  assert.equal(mergePoints(10), DOUBLE_WHALE_POINTS);
  assert.equal(mergePoints(99), 0);
});

test('Physik: Schwerkraft, Wand- und Bodenbegrenzung, Drehimpuls bei versetztem Stoß', () => {
  const world = createWorld();
  const dropped = dropAnimal(world, 2, -50);
  assert.ok(dropped);
  assert.equal(dropped.x, clampAimX(-50, 2));
  assert.equal(dropped.y, DROP_Y);
  // Cooldown sperrt sofortigen zweiten Abwurf
  assert.equal(dropAnimal(world, 2, 180), null);

  advance(world, 1.5);
  assert.equal(world.bodies.length, 1);
  const b = world.bodies[0];
  assert.ok(b.x >= b.r - 0.1 && b.x <= WORLD_WIDTH - b.r + 0.1);
  assert.ok(Math.abs(b.y - (WORLD_HEIGHT - b.r)) < 1.5, 'ruht auf dem Boden');

  // Zweites Tier leicht versetzt darüber fallen lassen -> erzeugt seitlichen Versatz und Drehung
  world.cooldown = 0;
  const second = dropAnimal(world, 3, b.x + 8);
  assert.ok(second);
  advance(world, 1.0);
  assert.equal(world.bodies.length, 2);
  assert.ok(Math.abs(second.omega) > 0 || Math.abs(second.angle) > 0.01, 'versetzter Stoß erzeugt Drehung');
});

test('Verschmelzen: zwei gleiche Tiere werden eins größer, Dreierkontakt erzeugt genau einen Merge', () => {
  const world = createWorld();
  // Zwei Küken (Stufe 2) direkt nebeneinander überlappend
  restoreBalls(world, [
    [2, 180, 500],
    [2, 195, 500],
  ]);
  const res = stepWorld(world, 1 / 60);
  assert.equal(res.merges.length, 1);
  assert.equal(res.merges[0].tier, 3);
  assert.equal(world.bodies.length, 1);
  assert.equal(world.bodies[0].tier, 3);
  assert.equal(world.score, mergePoints(2));

  // Drei Marienkäfer (Stufe 0) berühren sich gleichzeitig -> genau ein Paar verschmilzt
  const world3 = createWorld();
  restoreBalls(world3, [
    [0, 180, 500],
    [0, 192, 500],
    [0, 186, 488],
  ]);
  const res3 = stepWorld(world3, 1 / 60);
  assert.equal(res3.merges.length, 1, 'keine Doppel-Verschmelzung desselben Tiers im selben Schritt');
  assert.equal(world3.bodies.length, 2, 'ein Marienkäfer bleibt übrig, plus eine neue Maus');
});

test('Doppel-Wal verschwindet mit 100 Punkten und Kombo zählt bei Kettenreaktion', () => {
  const world = createWorld();
  restoreBalls(world, [
    [10, 140, 440],
    [10, 220, 440],
  ]);
  const res = stepWorld(world, 1 / 60);
  assert.equal(res.merges.length, 1);
  assert.equal(res.merges[0].doubleWhale, true);
  assert.equal(world.bodies.length, 0, 'beide Wale verschwinden');
  assert.equal(world.score, DOUBLE_WHALE_POINTS);
  assert.equal(world.doubleWhales, 1);

  // Kombo-Kette innerhalb von COMBO_WINDOW
  const comboWorld = createWorld();
  restoreBalls(comboWorld, [
    [0, 100, 520],
    [0, 110, 520],
    [1, 240, 520],
    [1, 252, 520],
  ]);
  const resCombo = stepWorld(comboWorld, 1 / 60);
  assert.equal(resCombo.merges.length, 2);
  assert.equal(comboWorld.combo, 2);
  assert.equal(comboWorld.maxCombo, 2);
});

test('Überlauf-Linie: frisches Tier löst kein Game Over aus, liegenbleibendes Tier nach Gnadenfrist schon', () => {
  // Frisches Tier startet über DANGER_Y, fällt aber durch und löst keinen Verlust aus
  const freshWorld = createWorld();
  dropAnimal(freshWorld, 4, 180);
  const early = advance(freshWorld, 1.5);
  assert.equal(early.gameOver, false);
  assert.equal(freshWorld.status, 'playing');

  // Ein voller Stapel bis über DANGER_Y löst nach OVERFLOW_GRACE Game Over aus
  const fullWorld = createWorld();
  restoreBalls(fullWorld, [
    [10, 180, WORLD_HEIGHT - ANIMALS[10].radius], // Wal unten (y=450, Oberkante 340)
    [9, 180, 340 - ANIMALS[9].radius], // Elefant darüber (y=244, Oberkante 148)
    [7, 180, 148 - ANIMALS[7].radius], // Löwe darüber (y=77, Oberkante 6 < DANGER_Y=82!)
  ]);
  const beforeGrace = advance(fullWorld, 1.0);
  assert.equal(beforeGrace.gameOver, false);
  assert.ok(fullWorld.overflowTime > 0.8);

  const afterGrace = advance(fullWorld, OVERFLOW_GRACE + 0.5);
  assert.equal(afterGrace.gameOver, true);
  assert.equal(fullWorld.status, 'over');
});

test('Überlauf-Timer sinkt wieder auf 0, wenn kein Tier mehr über der Linie liegt', () => {
  const world = createWorld();
  restoreBalls(world, [
    [10, 180, 450],
    [9, 180, 244],
    [7, 180, 77],
  ]);
  advance(world, 1.0);
  assert.ok(world.overflowTime > 0.5);
  // Oberes Tier wird entfernt (z. B. durch Verschmelzen darunter abgesunken)
  world.bodies.pop();
  advance(world, 1.0);
  assert.equal(world.overflowTime, 0);
  assert.equal(world.status, 'playing');
});

test('Tages-Folge bleibt für festes Datum stabil und unterscheidet sich je Tag', () => {
  const seq = Array.from({ length: 10 }, (_, i) => dailyTierAt('2026-12-12', i));
  assert.deepEqual(seq, [0, 0, 4, 3, 3, 2, 2, 1, 1, 0]);
  for (let i = 0; i < 40; i++) {
    const t = dailyTierAt('2026-12-12', i);
    assert.ok(Number.isInteger(t) && t >= 0 && t <= (i < 2 ? 2 : DROP_MAX_TIER));
  }
  const otherDay = Array.from({ length: 10 }, (_, i) => dailyTierAt('2026-12-13', i));
  assert.notDeepEqual(seq, otherDay);
});

test('Kompakte Speicherung von 40 Tieren bleibt unter 1500 Bytes', () => {
  const world = createWorld();
  const sample = [];
  for (let i = 0; i < 40; i++) {
    sample.push([i % 5, 30 + ((i * 37) % 300), 200 + ((i * 29) % 320)]);
  }
  restoreBalls(world, sample);
  const serialized = serializeBalls(world);
  assert.equal(serialized.length, 40);
  assert.ok(JSON.stringify(serialized).length < 1500);
});

test('Profil-Abgleich, keine Doppelzählung und fehlende Suika-Daten in alten Profilen', () => {
  const empty = emptySuikaData();
  assert.equal(empty.daily, null);
  assert.equal(empty.classic, null);

  // Altes Profil ohne suika-Schlüssel wird sauber ergänzt; umgekehrt bleiben unbekannte Schlüssel erhalten
  const old = normalizeProfileData({});
  assert.deepEqual(old.suika, empty);

  // Laufender Rekord + beendete Runde zählen Wale und Runden exakt einmal
  const sec = emptySuikaData();
  const game = newDailyGame('2026-12-12');
  game.score = 1234;
  game.bestTier = 10;
  game.whales = 1;
  game.drops = 35;
  game.maxCombo = 4;

  syncLiveProgress(sec, game);
  syncLiveProgress(sec, game);
  assert.equal(sec.stats.whales, 1);
  assert.equal(sec.stats.bestScore, 1234);

  game.status = 'over';
  const r1 = recordRunFinished(sec, game);
  const r2 = recordRunFinished(sec, game);
  assert.equal(r1.isBestScore, true);
  assert.equal(sec.stats.played, 1, 'beendetes Spiel wird nicht doppelt gezählt');
  assert.equal(sec.stats.dailyPlayed, 1);
  assert.equal(sec.stats.whales, 1, 'Wal wird nicht doppelt gezählt');
  assert.equal(r2.isBestScore, true);

  // Konflikt-Zusammenführung zwischen zwei Geräten
  const remote = emptySuikaData();
  remote.daily = { ...newDailyGame('2026-12-12'), score: 900, drops: 20, status: 'playing', balls: [[0, 100, 500]] };
  remote.stats.played = 3;
  remote.stats.bestScore = 1500;

  const local = emptySuikaData();
  local.daily = { ...newDailyGame('2026-12-12'), score: 1100, drops: 25, status: 'over', recorded: true };
  local.classic = { ...newClassicGame(), id: 'c1', drops: 5, score: 40, balls: [[1, 180, 520]] };
  local.stats.played = 4;
  local.stats.bestScore = 1200;

  const merged = mergeSuikaData(remote, local);
  assert.equal(merged.daily.status, 'over');
  assert.equal(merged.daily.score, 1100);
  assert.equal(merged.classic.id, 'c1');
  assert.equal(merged.stats.played, 4);
  assert.equal(merged.stats.bestScore, 1500);

  // reuseUnchangedSuika behält unveränderte Objekte
  const reused = reuseUnchangedSuika(local, normalizeSuikaData(structuredClone(local)));
  assert.equal(reused.daily, local.daily);
  assert.equal(reused.classic, local.classic);
});

test('Serie bricht nie durch Auslassen von Tier-Suika; Tages-Runde stützt gemeinsame Serie', () => {
  const profile = normalizeProfileData({
    dayStreak: { current: 5, max: 7, lastDay: '2026-12-11' },
  });
  // Auch ohne Suika-Aktivität bleibt die bestehende Serie am nächsten Tag (12.12.) intakt
  assert.equal(currentDayStreak(profile.dayStreak, '2026-12-12'), 5);

  // Wird Suika am 12.12. abgeschlossen, zählt das die gemeinsame Serie auf 6 hoch
  profile.dayStreak = recordDailyWin(profile.dayStreak, '2026-12-12');
  assert.equal(profile.dayStreak.current, 6);

  // Merge über shared/profile.js erhält dayStreak und suika sauber
  const remote = emptyProfileData();
  const merged = mergeProfileData(remote, profile);
  assert.equal(merged.dayStreak.current, 6);
});

test('Abzeichen, Ranglisten und Teilen-Text', () => {
  const data = emptyProfileData();
  data.suika.stats.bestTier = 10;
  data.suika.stats.whales = 1;
  data.suika.stats.doubleWhales = 1;
  data.suika.stats.bestScore = 3000;
  data.suika.stats.maxCombo = 5;
  data.suika.stats.played = 6;

  const unlocked = unlockSuikaAchievements(data, '2026-12-12T12:00:00.000Z');
  const ids = unlocked.map((a) => a.id);
  assert.ok(ids.includes('suika-pig'));
  assert.ok(ids.includes('suika-whale'));
  assert.ok(ids.includes('suika-double-whale'));
  assert.ok(ids.includes('suika-score-2500'));
  assert.ok(ids.includes('suika-combo-5'));
  assert.ok(ids.includes('suika-played-5'));
  assert.ok(!ids.includes('suika-score-5000'));
  assert.equal(suikaAchievements(data).find((a) => a.id === 'suika-whale').earned, true);

  const p1 = { id: '1', name: 'Anna', data: structuredClone(data) };
  p1.data.suika.daily = { ...newDailyGame('2026-12-12'), score: 2200, bestTier: 8, drops: 40, status: 'over' };
  const p2 = { id: '2', name: 'Ben', data: emptyProfileData() };
  p2.data.suika.daily = { ...newDailyGame('2026-12-12'), score: 900, bestTier: 5, drops: 20, status: 'playing' };
  p2.data.suika.stats.bestScore = 4100;
  p2.data.suika.stats.played = 2;

  const dRank = dailyRanking([p2, p1], '2026-12-12');
  assert.equal(dRank[0].id, '1');
  assert.equal(dRank[1].tier, 1);

  const hRank = highscoreRanking([p1, p2]);
  assert.equal(hRank[0].id, '2');

  const cRank = collectionRanking([p2, p1]);
  assert.equal(cRank[0].id, '1');

  const text = shareSummary(p1.data.suika.daily, 'https://example.com/suika/');
  assert.match(text, /Tier-Suika #/);
  assert.match(text, /2\.200 Punkte/);
  assert.match(text, /Nilpferd/);
});

test('Türme kippen: ein Pixel Versatz reicht, damit Würfe an derselben Stelle nicht nach wenigen Tieren enden', () => {
  const world = createWorld();
  for (let n = 0; n < 40 && world.status === 'playing'; n++) {
    dropAnimal(world, dailyTierAt('2026-12-22', n), WORLD_WIDTH / 2 + (n % 2 ? 0.6 : -0.6));
    for (let k = 0; k < 40; k++) stepWorld(world, 1 / 60);
  }
  assert.equal(world.status, 'playing');
});
