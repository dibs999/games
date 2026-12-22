// Startseite: Profil wählen (oder anlegen), dann das Spiel.
// Das gewählte Profil merkt sich der Browser, jedes Spiel lädt es von dort.

import { $, el, fillAvatar, openDialog, createToaster, bindDialogs } from './shared/ui.js';
import { berlinDayKey } from './shared/day.js';
import { currentDayStreak, solvedToday } from './shared/streak.js';
import { emptyProfileData } from './shared/profile.js';
import {
  DUEL_GAMES,
  PENALTY_MS,
  challenge,
  declineDuel,
  duelTitle,
  duelsFor,
  resultText,
  scoreAgainst,
} from './shared/duel.js';
import { lastProfileId, loadProfile, rememberProfile } from './shared/session.js';
import {
  isCloud,
  listProfiles,
  createProfile,
  flushPending,
  cleanName,
  saveProfile,
  setActiveProfile,
  listLocalOnlyProfiles,
  importLocalProfile,
} from './shared/store.js';
import { achievements as wordleAchievements } from './wordle/game.js';
import { sudokuAchievements, formatTime, gameProgress } from './sudoku/data.js';
import { dailyDifficulty, DIFFICULTIES } from './sudoku/logic.js';
import { crosswordAchievements, gameProgress as crosswordProgress } from './crossword/data.js';
import { numbersAchievements, gameProgress as numbersProgress } from './numbers/data.js';
import { dailyDifficulty as numbersDifficulty, DIFFICULTIES as NUMBERS_LEVELS } from './numbers/logic.js';
import { dailyDifficulty as crosswordDifficulty, DIFFICULTIES as CROSSWORD_LEVELS } from './crossword/logic.js';
import { suikaAchievements, formatScore } from './suika/data.js';
import { ANIMALS, drawAnimal } from './suika/animals.js';

const els = {
  profileScreen: $('profile-screen'),
  profileList: $('profile-list'),
  profileStatus: $('profile-status'),
  profileToasts: $('profile-toasts'),
  localHint: $('local-hint'),
  localImport: $('local-import'),
  localImportList: $('local-import-list'),
  newProfileButton: $('new-profile-button'),
  newProfileDialog: $('new-profile-dialog'),
  newProfileForm: $('new-profile-form'),
  newProfileName: $('new-profile-name'),
  newProfileError: $('new-profile-error'),
  gamesScreen: $('games-screen'),
  badges: $('games-badges'),
  streakCard: $('streak-card'),
  streakDays: $('streak-days'),
  streakLabel: $('streak-label'),
  todayGames: $('today-games'),
  streakText: $('streak-text'),
  gameList: $('game-list'),
  switchProfile: $('switch-profile'),
  duelOpen: $('duel-open'),
  duelSection: $('duel-section'),
  duelNew: $('duel-new'),
  duelPair: $('duel-pair'),
  duelList: $('duel-list'),
  duelDialog: $('duel-dialog'),
  duelForm: $('duel-form'),
  duelOpponents: $('duel-opponents'),
  duelGames: $('duel-games'),
  duelLevels: $('duel-levels'),
  duelRule: $('duel-rule'),
  duelSubmit: $('duel-submit'),
};

const state = {
  profiles: [],
  profile: null, // das gewählte Profil (Spielauswahl sichtbar)
  today: berlinDayKey(),
  loadToken: 0,
  selectToken: 0,
};

const toast = createToaster(() => els.profileToasts);

// ---------- Spiele ----------

// Kacheln für die Bilder: Zeichen je Zelle, '.' ist leer. marks: Klasse je Zelle (Farbe).
function cells(className, columns, letters, marks = {}) {
  const spans = [...letters].map((ch, i) => `<i class="${ch === '.' ? 'is-void' : ''} ${marks[i] || ''}">${ch === '.' || ch === '_' ? '' : ch}</i>`);
  return `<span class="art ${className}" style="--n:${columns}">${spans.join('')}</span>`;
}

// Ein kleiner Tierhaufen, gezeichnet wie im Spiel: [Stufe, x, y] in einem Feld von 300 × 200.
const PILE = [[7, 78, 152], [5, 196, 172], [3, 146, 96], [6, 270, 118], [2, 206, 98], [1, 118, 60], [0, 232, 70]];

function drawPile(canvas) {
  const scale = 2;
  canvas.width = 300 * scale;
  canvas.height = 220 * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  for (const [tier, x, y] of PILE) {
    ctx.save();
    ctx.translate(x, y);
    drawAnimal(ctx, tier, ANIMALS[tier].radius * 0.98, { angle: ((x * 7) % 40) / 100 - 0.2 });
    ctx.restore();
  }
}

// Hier kommen weitere Spiele dazu: Ordner, Name, Kurzbeschreibung, Bild (art) und eine Zeile Stand zum Profil.
const GAMES = [
  {
    id: 'wordle',
    href: 'wordle/',
    name: 'Wordle',
    text: 'Errate das Wort in sechs Versuchen',
    art: cells('art-wordle', 5, 'SPIEL', { 0: 'is-present', 2: 'is-correct', 3: 'is-correct', 1: 'is-absent' }),
    status(data) {
      const pills = [];
      const daily = data.daily;
      if (daily?.day === state.today && daily.status === 'won') {
        pills.push({ text: `✓ ${daily.guesses.length}/6`, kind: 'win' });
      } else if (daily?.day === state.today && daily.status === 'lost') {
        pills.push({ text: 'Nicht geschafft', kind: 'open' });
      } else pills.push({ text: 'Offen', kind: 'open' });
      return pills;
    },
    doneToday: (data) => data.daily?.day === state.today && data.daily.status !== 'playing',
  },
  {
    id: 'sudoku',
    href: 'sudoku/',
    name: 'Sudoku',
    text: 'Zahlenrätsel in drei Stufen',
    art: cells('art-sudoku', 3, '5_71_924_', { 1: 'is-user', 4: 'is-pick' }),
    status(data) {
      const pills = [];
      const daily = data.sudoku.daily;
      if (daily?.day === state.today && daily.status === 'won') {
        pills.push({ text: `✓ ${formatTime(daily.time)}`, kind: 'win' });
      } else if (daily?.day === state.today && gameProgress(daily) >= 1000) {
        pills.push({ text: 'Angefangen', kind: 'open' });
      } else pills.push({ text: `Offen, ${DIFFICULTIES[dailyDifficulty(state.today)].label.toLowerCase()}`, kind: 'open' });
      return pills;
    },
    doneToday: (data) => data.sudoku.daily?.day === state.today && data.sudoku.daily.status === 'won',
  },
  {
    id: 'crossword',
    href: 'crossword/',
    name: 'Kreuzworträtsel',
    text: 'Wörter erraten mit Hinweisen',
    art: cells('art-crossword', 6, 'RÄTSEL..O.....R...', { 0: 'is-pick', 1: 'is-word', 2: 'is-word', 3: 'is-word', 4: 'is-word', 5: 'is-word' }),
    status(data) {
      const pills = [];
      const daily = data.crossword.daily;
      if (daily?.day === state.today && daily.status === 'won') {
        pills.push({ text: `✓ ${formatTime(daily.time)}`, kind: 'win' });
      } else if (daily?.day === state.today && crosswordProgress(daily) >= 1000) {
        pills.push({ text: 'Angefangen', kind: 'open' });
      } else {
        const level = CROSSWORD_LEVELS[crosswordDifficulty(state.today)].label.toLowerCase();
        pills.push({ text: `Offen, ${level}`, kind: 'open' });
      }
      return pills;
    },
    doneToday: (data) => data.crossword.daily?.day === state.today && data.crossword.daily.status === 'won',
  },
  {
    id: 'numbers',
    href: 'numbers/',
    name: 'Zahlenjagd',
    text: 'Mit Rechnen zur Zielzahl',
    art: '<span class="art art-numbers"><i>7</i><i class="is-op">×</i><i>8</i></span>',
    status: (data) => puzzleStatus(data, 'numbers', numbersProgress, numbersDifficulty, NUMBERS_LEVELS),
    doneToday: (data) => data.numbers.daily?.day === state.today && data.numbers.daily.status === 'won',
  },
  {
    id: 'suika',
    href: 'suika/',
    name: 'Tier-Suika',
    text: 'Tiere stapeln und verschmelzen bis zum Wal',
    art: '<canvas class="art art-suika"></canvas>',
    status(data) {
      const pills = [];
      const daily = data.suika.daily;
      if (daily?.day === state.today && daily.status === 'over') {
        pills.push({ text: `✓ ${formatScore(daily.score)} Pkt.`, kind: 'win' });
      } else if (daily?.day === state.today && daily.drops > 0) {
        pills.push({ text: 'Angefangen', kind: 'open' });
      } else {
        pills.push({ text: 'Offen', kind: 'open' });
      }
      if (data.suika.stats.bestScore > 0) {
        pills.push({ text: `Rekord ${formatScore(data.suika.stats.bestScore)}`, kind: 'badge' });
      }
      return pills;
    },
    doneToday: (data) => data.suika.daily?.day === state.today && data.suika.daily.status === 'over',
  },
];

// Stand eines Rätselspiels mit Tagesrätsel (Abschnitt im Profil): gelöst mit Zeit, läuft oder offen mit Stufe.
function puzzleStatus(data, section, progress, levelOf, levels) {
  const daily = data[section].daily;
  if (daily?.day === state.today && daily.status === 'won') return [{ text: `✓ ${formatTime(daily.time)}`, kind: 'win' }];
  if (daily?.day === state.today && progress(daily) >= 1000) return [{ text: 'Angefangen', kind: 'open' }];
  return [{ text: `Offen, ${levels[levelOf(state.today)].label.toLowerCase()}`, kind: 'open' }];
}

function earnedBadges(data) {
  return [
    ...wordleAchievements(data),
    ...sudokuAchievements(data),
    ...crosswordAchievements(data),
    ...numbersAchievements(data),
    ...suikaAchievements(data),
  ].filter((a) => a.earned).length;
}

// ---------- Profile ----------

function setProfileStatus(message, { error = false, retry = false } = {}) {
  els.profileStatus.replaceChildren(message);
  els.profileStatus.classList.toggle('is-error', error);
  if (retry) {
    const button = el('button', 'button button-secondary', 'Erneut versuchen');
    button.type = 'button';
    button.style.marginTop = '0.8rem';
    button.addEventListener('click', () => loadProfiles());
    els.profileStatus.append(document.createElement('br'), button);
  }
}

function profilePills(data) {
  const pills = [];
  const badges = earnedBadges(data);
  if (badges > 0) pills.push({ text: `🏅 ${badges}`, kind: 'badge' });
  // Gemeinsame Tages-Serie: grün, wenn heute schon ein Tagesrätsel gelöst wurde.
  const streak = currentDayStreak(data.dayStreak, state.today);
  if (solvedToday(data.dayStreak, state.today)) pills.push({ text: `🔥 ${streak} ✓`, kind: 'win' });
  else if (streak > 0) pills.push({ text: `🔥 ${streak}`, kind: 'streak' });
  else pills.push({ text: 'Heute offen', kind: 'open' });
  return pills;
}

function renderProfiles() {
  const lastId = lastProfileId();
  const sorted = [...state.profiles].sort((a, b) => {
    if (a.id === lastId) return -1;
    if (b.id === lastId) return 1;
    return a.name.localeCompare(b.name, 'de');
  });

  els.profileList.replaceChildren(
    ...sorted.map((profile) => {
      const li = el('li');
      const button = el('button', 'profile-card');
      button.type = 'button';
      button.dataset.id = profile.id;
      if (profile.id === lastId) {
        button.classList.add('is-last');
      }
      const avatar = el('span', 'avatar');
      avatar.setAttribute('aria-hidden', 'true');
      fillAvatar(avatar, profile.name);
      const meta = el('span', 'profile-card-meta');
      for (const part of profilePills(profile.data)) meta.append(el('span', `pill pill-${part.kind}`, part.text));
      const name = el('span', 'profile-card-name', profile.name);
      if (profile.id === lastId) name.append(el('small', 'badge-last', 'Zuletzt gespielt'));
      button.append(avatar, name, meta);
      li.append(button);
      return li;
    }),
  );

  if (state.profiles.length === 0) setProfileStatus('Noch keine Profile. Leg das erste an!');
}

function renderLocalImport() {
  const locals = listLocalOnlyProfiles();
  els.localImport.hidden = locals.length === 0;
  els.localImportList.replaceChildren(
    ...locals.map((profile) => {
      const li = el('li');
      const avatar = el('span', 'avatar');
      avatar.setAttribute('aria-hidden', 'true');
      fillAvatar(avatar, profile.name);
      const button = el('button', 'button', 'Online übernehmen');
      button.type = 'button';
      button.dataset.importId = profile.id;
      button.setAttribute('aria-label', `${profile.name} online übernehmen`);
      li.append(avatar, el('span', 'local-import-name', profile.name), button);
      return li;
    }),
  );
}

async function importProfile(button) {
  button.disabled = true;
  button.parentElement.querySelector('.local-import-error')?.remove();
  try {
    const profile = await importLocalProfile(button.dataset.importId);
    state.profiles.push(profile);
    setProfileStatus('');
    renderProfiles();
    renderLocalImport();
    toast(`${profile.name} ist jetzt auf allen Geräten verfügbar`, 2500);
  } catch (error) {
    button.disabled = false;
    const message = el(
      'span',
      'local-import-error',
      error.code === 'duplicate' ? 'Diesen Namen gibt es online schon.' : error.message || 'Übernehmen fehlgeschlagen.',
    );
    message.setAttribute('role', 'alert');
    button.parentElement.append(message);
  }
}

// quiet: bereits angezeigte Profile stehen lassen und nur im Hintergrund auffrischen.
async function loadProfiles({ quiet = false } = {}) {
  const token = ++state.loadToken;
  if (!quiet) setProfileStatus('Profile werden geladen …');
  try {
    const profiles = await listProfiles();
    if (token !== state.loadToken) return;
    state.profiles = profiles;
    setProfileStatus('');
    renderProfiles();
    renderLocalImport();
  } catch (error) {
    if (token !== state.loadToken) return;
    if (quiet) setProfileStatus('Offline – zuletzt geladener Stand.');
    else setProfileStatus(error.message || 'Profile konnten nicht geladen werden.', { error: true, retry: true });
  }
}

function showProfileScreen() {
  state.selectToken += 1;
  state.profile = null;
  setActiveProfile(null);
  els.gamesScreen.hidden = true;
  els.profileScreen.hidden = false;
  if (state.profiles.length > 0) {
    setProfileStatus('');
    renderProfiles();
  }
  loadProfiles({ quiet: state.profiles.length > 0 });
}

// ---------- Spielauswahl ----------

// Die gemeinsame Serie: Es zählt, dass an einem Tag irgendein Tagesrätsel gelöst wurde.
function renderToday(data) {
  const streak = currentDayStreak(data.dayStreak, state.today);
  const solved = solvedToday(data.dayStreak, state.today);
  els.streakDays.textContent = streak;
  els.streakLabel.textContent = streak === 1 ? 'Tag in Folge' : 'Tage in Folge';
  els.todayGames.replaceChildren(
    ...GAMES.map((game) => {
      const done = game.doneToday(data);
      const li = el('li', done ? 'is-done' : '');
      li.dataset.game = game.id;
      li.append(el('span', 'sr-only', `${game.name}: ${done ? 'erledigt' : 'offen'}`));
      return li;
    }),
  );
  const done = GAMES.filter((game) => game.doneToday(data)).length;
  const record = data.dayStreak.max > streak ? ` Dein Rekord: ${data.dayStreak.max}.` : '';
  if (solved) els.streakText.textContent = `Heute ${done} von ${GAMES.length} erledigt.${record}`;
  else if (streak > 0) els.streakText.textContent = `Löse heute ein Tagesrätsel, dann geht die Serie weiter.${record}`;
  else els.streakText.textContent = `Löse ein Tagesrätsel, um eine Serie zu starten.${record}`;
}

function renderGames() {
  const { profile } = state;
  fillAvatar(els.switchProfile.querySelector('.avatar'), profile.name);
  els.switchProfile.querySelector('.profile-chip-name').textContent = profile.name;
  els.switchProfile.setAttribute('aria-label', `${profile.name} – Profil wechseln`);
  const badges = earnedBadges(profile.data);
  els.badges.textContent = badges > 0 ? `${badges} Abzeichen gesammelt. Welche, steht in jedem Spiel unter „Statistik“.` : '';
  renderToday(profile.data);

  els.gameList.replaceChildren(
    ...GAMES.map((game) => {
      const li = el('li');
      li.dataset.game = game.id;
      const link = el('a', 'game-card');
      link.href = game.href;
      const art = el('span', 'game-art');
      art.setAttribute('aria-hidden', 'true');
      art.innerHTML = game.art; // feste Zeichenketten aus GAMES, keine Nutzereingaben
      const status = el('span', 'game-status');
      for (const part of game.status(profile.data)) status.append(el('span', `game-state is-${part.kind}`, part.text));
      const body = el('span', 'game-body');
      body.append(el('strong', 'game-name', game.name), el('span', 'game-text', game.text), status);
      link.append(art, body);
      li.append(link);
      return li;
    }),
  );
  const pile = els.gameList.querySelector('canvas');
  if (pile) drawPile(pile);
}

// ---------- Duelle ----------

const DUELS_SHOWN = 6;
const seenKey = () => `wordle-de:duels-seen:${state.profile.id}`;

function seenDuels() {
  try {
    return new Set(JSON.parse(localStorage.getItem(seenKey())) || []);
  } catch {
    return new Set();
  }
}

function avatarOf(name) {
  const avatar = el('span', 'avatar');
  avatar.setAttribute('aria-hidden', 'true');
  fillAvatar(avatar, name);
  return avatar;
}

const others = () => state.profiles.filter((profile) => profile.id !== state.profile.id);

// Eigenes Profil mit dem aktuellen Stand, alle anderen wie zuletzt geladen.
const myDuels = () => duelsFor([state.profile, ...others()], state.profile.id);

function openDuelItem(duel) {
  const { name } = duel.opponent;
  const li = el('li', 'duel-invite');
  li.dataset.game = duel.game;
  const text = el('span', 'duel-invite-text');
  text.append(
    el('strong', '', duel.incoming ? `${name} fordert dich heraus` : `Dein Duell gegen ${name}`),
    el('span', '', duelTitle(duel)),
    el('span', '', duel.theirs ? `Zu schlagen: ${resultText(duel.game, duel.theirs)}` : `${name} hat noch nicht gespielt`),
  );
  const play = el('a', 'button', 'Spielen');
  play.href = `${duel.game}/?duell=${encodeURIComponent(duel.id)}`;
  play.setAttribute('aria-label', `Duell gegen ${name} spielen: ${duelTitle(duel)}`);
  const actions = el('span', 'duel-invite-actions');
  actions.append(play);
  if (duel.incoming) {
    const decline = el('button', 'duel-decline', 'Ablehnen');
    decline.type = 'button';
    decline.setAttribute('aria-label', `Duell von ${name} ablehnen`);
    decline.addEventListener('click', async () => {
      declineDuel(state.profile.data, duel);
      renderDuels();
      await saveProfile(state.profile);
    });
    actions.append(decline);
  }
  li.append(avatarOf(name), text, actions);
  return li;
}

const OUTCOME = { won: 'Gewonnen', lost: 'Verloren', draw: 'Unentschieden' };

function duelRow(duel, all, isNew) {
  const { name } = duel.opponent;
  const li = el('li', `duel-row is-${duel.outcome || duel.state}`);
  const text = el('span', 'duel-row-text');
  let headline = `Warten auf ${name}`;
  if (duel.state === 'declined') headline = `${name} hat abgelehnt`;
  if (duel.outcome) headline = `${OUTCOME[duel.outcome]} gegen ${name}`;
  const title = el('strong', '', headline);
  if (isNew) title.append(' ', el('span', 'duel-new', 'Neu'));
  text.append(title, el('span', '', duelTitle(duel)));
  if (duel.outcome) text.append(el('span', '', `Du ${resultText(duel.game, duel.mine)}, ${name} ${resultText(duel.game, duel.theirs)}`));
  else if (duel.mine) text.append(el('span', '', `Du: ${resultText(duel.game, duel.mine)}`));
  li.append(avatarOf(name), text);
  if (duel.outcome) {
    const { won, lost } = scoreAgainst(all, duel.opponent.id);
    const again = el('button', 'button button-secondary', 'Revanche');
    again.type = 'button';
    again.addEventListener('click', () => openDuelDialog({ to: duel.opponent.id, game: duel.game, level: duel.level }));
    const side = el('span', 'duel-row-side');
    const score = el('span', 'duel-score', `${won} : ${lost}`);
    score.setAttribute('aria-label', `Stand gegen ${name}: ${won} zu ${lost}`);
    side.append(score, again);
    li.append(side);
  }
  return li;
}

function renderDuels() {
  if (!state.profile) return;
  const all = myDuels();
  const open = all.filter((duel) => duel.state === 'open');
  const rest = all.filter((duel) => duel.state !== 'open');
  els.duelOpen.hidden = open.length === 0;
  els.duelOpen.replaceChildren(...open.map(openDuelItem));
  // „Neu“ sind Ergebnisse, die auf diesem Gerät noch nicht zu sehen waren. Sie stehen oben.
  const seen = seenDuels();
  const isNew = (duel) => Boolean(duel.outcome) && !seen.has(duel.id);
  const sorted = [...rest].sort((a, b) => isNew(b) - isNew(a));
  els.duelList.replaceChildren(...sorted.slice(0, DUELS_SHOWN).map((duel) => duelRow(duel, all, isNew(duel))));
  try {
    localStorage.setItem(seenKey(), JSON.stringify(rest.filter((duel) => duel.outcome).map((duel) => duel.id)));
  } catch {
    // Privater Modus o. Ä.
  }
  els.duelSection.hidden = false;
  const rival = open[0]?.opponent.name || rest[0]?.opponent.name || others()[0]?.name;
  els.duelPair.replaceChildren(avatarOf(state.profile.name), avatarOf(rival || '?'));
}

// Die Profile der anderen im Hintergrund laden, dann die Duelle zeigen.
async function loadDuels() {
  const { profile } = state;
  if (state.profiles.length > 0) renderDuels();
  try {
    const profiles = await listProfiles();
    if (state.profile !== profile) return;
    state.profiles = profiles;
  } catch {
    // Offline: Duelle zeigen, soweit bekannt.
  }
  if (state.profile === profile) renderDuels();
}

function radio(name, value, checked) {
  const input = el('input');
  input.type = 'radio';
  input.name = name;
  input.value = value;
  input.checked = checked;
  input.required = true;
  return input;
}

const RULE = {
  wordle: 'Weniger Versuche gewinnen, bei Gleichstand die kürzere Zeit.',
  suika: 'Beide bekommen dieselbe Tier-Reihenfolge. Mehr Punkte gewinnen.',
};
const TIME_RULE = `Die kürzere Zeit gewinnt. Jeder Fehler kostet ${PENALTY_MS / 1000} Sekunden.`;

function syncDuelForm() {
  const game = els.duelForm.elements.game.value;
  els.duelLevels.hidden = !DUEL_GAMES[game]?.levels;
  els.duelRule.textContent = RULE[game] || TIME_RULE;
}

function openDuelDialog({ to = null, game = null, level = null } = {}) {
  const rivals = others();
  if (rivals.length === 0) {
    toast('Für ein Duell braucht ihr ein zweites Profil.', 2800);
    return;
  }
  const last = myDuels()[0];
  const rival = to || last?.opponent.id || rivals[0].id;
  els.duelOpponents.replaceChildren(
    ...rivals.map((profile, i) => {
      const label = el('label');
      const face = el('span');
      face.append(avatarOf(profile.name), el('span', '', profile.name));
      label.append(radio('to', profile.id, profile.id === rival || (i === 0 && !rivals.some((r) => r.id === rival))), face);
      return label;
    }),
  );
  const wanted = DUEL_GAMES[game] ? game : last?.game || 'sudoku';
  els.duelGames.replaceChildren(
    ...Object.entries(DUEL_GAMES).map(([key, { name }]) => {
      const label = el('label');
      label.dataset.game = key;
      label.append(radio('game', key, key === wanted), el('span', '', name));
      return label;
    }),
  );
  if (level) els.duelForm.elements.level.value = level;
  els.duelSubmit.disabled = false;
  syncDuelForm();
  openDialog(els.duelDialog);
}

async function submitDuel(event) {
  event.preventDefault();
  const { to, game, level } = els.duelForm.elements;
  els.duelSubmit.disabled = true;
  const id = challenge(state.profile.data, { game: game.value, level: DUEL_GAMES[game.value].levels ? level.value : '', to: to.value });
  const result = await saveProfile(state.profile);
  if (result.status === 'ok') {
    window.location.href = `${game.value}/?duell=${id}`;
    return;
  }
  els.duelSubmit.disabled = false;
  toast(result.status === 'offline' ? 'Für ein Duell musst du online sein.' : 'Speichern hat nicht geklappt. Bitte nochmal versuchen.', 3000);
}

// Aus einem Spiel über „Jemanden herausfordern“ gekommen: Der Dialog ist schon passend ausgefüllt.
function openRequestedDuel() {
  const params = new URLSearchParams(location.search);
  if (!params.has('herausfordern')) return;
  history.replaceState(null, '', location.pathname);
  openDuelDialog({ game: params.get('herausfordern'), level: params.get('stufe') });
}

function showGames(profile) {
  state.profile = profile;
  els.profileScreen.hidden = true;
  els.gamesScreen.hidden = false;
  renderGames();
  return loadDuels();
}

async function selectProfile(id) {
  const token = ++state.selectToken;
  const card = els.profileList.querySelector(`[data-id="${CSS.escape(id)}"]`);
  card?.classList.add('is-loading');
  let profile;
  try {
    profile = await loadProfile(id);
  } catch (error) {
    card?.classList.remove('is-loading');
    toast(error.message || 'Profil konnte nicht geladen werden.', 3000);
    return;
  }
  card?.classList.remove('is-loading');
  // Ein späterer Klick hat diese Auswahl überholt.
  if (token !== state.selectToken) return;
  if (!profile) {
    state.profiles = state.profiles.filter((p) => p.id !== id);
    renderProfiles();
    toast('Dieses Profil gibt es nicht mehr.', 3000);
    return;
  }
  state.today = berlinDayKey();
  rememberProfile(id);
  showGames(profile);
}

async function submitNewProfile(event) {
  event.preventDefault();
  const name = cleanName(els.newProfileName.value);
  if (!name) {
    els.newProfileError.textContent = 'Bitte einen Namen eingeben.';
    return;
  }
  if (state.profiles.some((p) => p.name.toLocaleLowerCase('de') === name.toLocaleLowerCase('de'))) {
    els.newProfileError.textContent = 'Diesen Namen gibt es schon. Wähle ihn in der Liste aus.';
    return;
  }
  const submit = els.newProfileForm.querySelector('[type="submit"]');
  submit.disabled = true;
  els.newProfileError.textContent = '';
  try {
    const profile = await createProfile(name, emptyProfileData());
    state.profiles.push(profile);
    els.newProfileDialog.close();
    await selectProfile(profile.id);
  } catch (error) {
    if (error.code === 'duplicate') {
      // Jemand anderes hat den Namen gerade angelegt: Liste auffrischen, damit das Profil sichtbar wird.
      els.newProfileError.textContent = 'Diesen Namen gibt es schon. Wähle ihn in der Liste aus.';
      if (isCloud) loadProfiles({ quiet: true });
    } else {
      els.newProfileError.textContent = error.message || 'Profil konnte nicht angelegt werden.';
    }
  } finally {
    submit.disabled = false;
  }
}

// ---------- Ereignisse ----------

function bindEvents() {
  els.profileList.addEventListener('click', (event) => {
    const card = event.target.closest('.profile-card');
    if (card) selectProfile(card.dataset.id);
  });
  els.localImportList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-import-id]');
    if (button && !button.disabled) importProfile(button);
  });
  els.newProfileButton.addEventListener('click', () => {
    els.newProfileForm.reset();
    els.newProfileError.textContent = '';
    openDialog(els.newProfileDialog);
    els.newProfileName.focus();
  });
  els.newProfileForm.addEventListener('submit', submitNewProfile);
  els.switchProfile.addEventListener('click', async () => {
    if (state.profile) await flushPending(state.profile.id).catch(() => null);
    showProfileScreen();
  });
  els.duelNew.addEventListener('click', () => openDuelDialog());
  els.duelForm.addEventListener('change', syncDuelForm);
  els.duelForm.addEventListener('submit', submitDuel);
  bindDialogs();

  // Zurück von einem Spiel (auch aus dem Zwischenspeicher des Browsers): Stand neu laden, damit „Heute ✓“ stimmt.
  const refresh = () => {
    state.today = berlinDayKey();
    if (isCloud && !els.profileScreen.hidden) loadProfiles({ quiet: true });
    else if (state.profile) {
      loadProfile(state.profile.id)
        .then((profile) => {
          if (profile && state.profile) showGames(profile);
        })
        .catch(() => null);
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) refresh();
  });
}

// Mit gemerktem Profil gleich die Spielauswahl zeigen. „?wechseln“ (aus den Spielen) zeigt die Profilliste.
async function init() {
  bindEvents();
  els.localHint.hidden = isCloud;
  const wantsList = new URLSearchParams(location.search).has('wechseln');
  const lastId = lastProfileId();
  if (lastId && !wantsList) {
    try {
      const profile = await loadProfile(lastId);
      if (profile) {
        showGames(profile).then(openRequestedDuel);
        return;
      }
    } catch {
      // Nicht erreichbar: unten die Profilliste mit ihrer Fehlermeldung zeigen.
    }
  }
  showProfileScreen();
}

init();
