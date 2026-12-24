// Duelle innerhalb eines Spiels: „?duell=…“ aus der Adresse laden, Leiste über dem Spielfeld, Ergebnis im Dialog.
// Regeln und Speichern im Profil stehen in duel.js, das Anlegen und Annehmen auf der Startseite (hub.js).

import { listProfiles } from './store.js';
import { compareResults, duelRandom, duelsFor, recordDuel, resultText } from './duel.js';
import { $, el, fillAvatar } from './ui.js';

// Das angefangene Duell bleibt auf diesem Gerät (nicht im Profil), so wächst das Profil nicht.
const SAVE_PREFIX = 'wordle-de:duel:';

function readSaved(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeSaved(key, value) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    // Privater Modus o. Ä.: Dann geht es nach dem Neuladen von vorn los.
  }
}

// Lädt das Duell aus der Adresse. create(level, random, id, at) baut das Spiel dazu (at: Zeit der Herausforderung).
// Ergebnis: null (kein Duell), { error } oder das Duell mit play (Spielstand), save(), finish(result), refresh().
export async function loadDuel(profile, game, create) {
  const id = new URLSearchParams(location.search).get('duell');
  if (!id) return null;
  const find = async () => {
    const others = (await listProfiles()).filter((other) => other.id !== profile.id);
    return duelsFor([profile, ...others], profile.id).find((duel) => duel.id === id && duel.game === game);
  };
  let info;
  try {
    info = await find();
  } catch {
    return { error: 'Für ein Duell musst du online sein.' };
  }
  if (info?.mine) return { error: 'Dieses Duell hast du schon gespielt.' };
  if (!info || info.state === 'declined') return { error: 'Dieses Duell gibt es nicht mehr.' };
  const key = `${SAVE_PREFIX}${profile.id}:${id}`;
  const gameId = `duell-${id}`;
  const saved = readSaved(key);
  const duel = {
    ...info,
    play: saved?.id === gameId ? saved : { ...create(info.level, duelRandom(id), gameId, info.at), id: gameId },
    save: () => writeSaved(key, duel.mine ? null : duel.play),
    finish(result) {
      duel.mine = result;
      recordDuel(profile.data, info, result);
      duel.save();
    },
    // Vielleicht ist der andere inzwischen auch fertig.
    async refresh() {
      const now = await find().catch(() => null);
      if (now?.theirs) duel.theirs = now.theirs;
    },
  };
  return duel;
}

// Statt der Reiter: gegen wen es geht und was zu schlagen ist.
export function showDuelBar(screen, duel) {
  const tabs = screen.querySelector('.mode-tabs');
  tabs.hidden = true;
  const bar = el('div', 'duel-bar');
  const avatar = el('span', 'avatar avatar-small');
  avatar.setAttribute('aria-hidden', 'true');
  fillAvatar(avatar, duel.opponent.name);
  const text = el('span', 'duel-bar-text');
  text.append(
    el('strong', '', `Duell gegen ${duel.opponent.name}`),
    el('span', '', duel.theirs ? `Zu schlagen: ${resultText(duel.game, duel.theirs)}` : `${duel.opponent.name} hat noch nicht gespielt`),
  );
  bar.append(avatar, text);
  tabs.after(bar);
}

function headline(duel) {
  if (!duel.theirs) return `Jetzt ist ${duel.opponent.name} dran`;
  const order = compareResults(duel.game, duel.mine, duel.theirs);
  if (order > 0) return `Gewonnen gegen ${duel.opponent.name}!`;
  return order < 0 ? `${duel.opponent.name} war besser` : 'Unentschieden';
}

// Ergebnis des Duells im Ergebnisfeld des Statistik-Dialogs.
export function showDuelResult(duel) {
  const box = $('duel-result') || el('div', 'duel-result');
  box.id = 'duel-result';
  const draw = () => {
    const row = (name, result) => {
      const li = el('li');
      li.append(el('span', '', name), el('strong', '', resultText(duel.game, result)));
      return li;
    };
    const list = el('ul');
    list.append(row('Du', duel.mine), row(duel.opponent.name, duel.theirs));
    box.replaceChildren(el('h3', '', headline(duel)), list);
  };
  draw();
  if (!box.isConnected) document.querySelector('#result-section .result-actions').before(box);
  if (!duel.theirs) duel.refresh().then(draw);
}

// Knopf „Herausfordern“ unter der Statistik: führt zur Startseite, dort sind Spiel und Stufe schon gewählt.
export function addChallengeButton(game, levelNow = () => '') {
  const link = el('a', 'button button-secondary stats-ranking', 'Jemanden herausfordern');
  link.addEventListener('click', () => {
    link.href = `../?herausfordern=${game}${levelNow() ? `&stufe=${levelNow()}` : ''}`;
  });
  link.href = `../?herausfordern=${game}`;
  link.id = 'stats-challenge';
  $('stats-ranking').after(link);
}
