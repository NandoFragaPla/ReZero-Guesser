/** Regras do jogo da memória, sem DOM, para poder testar no Node. */

export const MEMORY_LEVELS = {
  easy: { pairs: 6, columns: 6 },
  medium: { pairs: 8, columns: 8 },
  hard: { pairs: 12, columns: 8 },
};

export function shuffle(list, random = Math.random) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Sorteia `pairs` personagens com imagens diferentes entre si. Dois nomes com
 * a mesma foto na wiki deixariam o par impossível de distinguir.
 */
export function pickMemoryCharacters(names, imageOf, pairs, random = Math.random) {
  const seen = new Set();
  const chosen = [];
  for (const name of shuffle(names, random)) {
    const image = imageOf(name);
    if (!image || seen.has(image)) continue;
    seen.add(image);
    chosen.push(name);
    if (chosen.length === pairs) break;
  }
  return chosen;
}

export function buildDeck(characters, random = Math.random) {
  return shuffle(
    characters.flatMap((name) => [name, name]),
    random,
  ).map((name, id) => ({ id, name, flipped: false, matched: false }));
}

export function createMemoryState(deck) {
  return { cards: deck, open: [], moves: 0, matches: 0, locked: false };
}

/**
 * Vira uma carta. Devolve o que aconteceu para a tela animar:
 * ignored, first, match, mismatch ou win.
 */
export function flipCard(state, id) {
  const card = state.cards[id];
  if (!card || state.locked || card.flipped || card.matched) return { type: "ignored" };
  card.flipped = true;
  state.open.push(card);
  if (state.open.length === 1) return { type: "first", card };

  state.moves++;
  const [a, b] = state.open;
  if (a.name === b.name) {
    a.matched = b.matched = true;
    state.open = [];
    state.matches++;
    const total = state.cards.length / 2;
    return { type: state.matches === total ? "win" : "match", cards: [a, b] };
  }
  state.locked = true;
  return { type: "mismatch", cards: [a, b] };
}

/** Desvira o par errado depois que a pessoa viu as duas cartas. */
export function hideMismatch(state) {
  for (const card of state.open) card.flipped = false;
  const hidden = state.open;
  state.open = [];
  state.locked = false;
  return hidden;
}

/** 3 estrelas perto do mínimo possível de jogadas, 1 quando passou muito. */
export function rateStars(moves, pairs) {
  if (moves <= Math.ceil(pairs * 1.5)) return 3;
  if (moves <= pairs * 2.5) return 2;
  return 1;
}

/** Melhor resultado: menos jogadas e, no empate, menos tempo. */
export function isBetterScore(candidate, best) {
  if (!best) return true;
  if (candidate.moves !== best.moves) return candidate.moves < best.moves;
  return candidate.seconds < best.seconds;
}
