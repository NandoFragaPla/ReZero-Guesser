import { confetti, formatTime, preloadImages, prefersReducedMotion, replayAnimation } from "./effects.js";
import { format, getLang, t } from "./i18n.js";
import {
  MEMORY_LEVELS,
  buildDeck,
  createMemoryState,
  flipCard,
  hideMismatch,
  isBetterScore,
  rateStars,
  shuffle,
} from "./memory_logic.js";
import { readJSON, writeJSON } from "./storage.js";
import { TAROT_BACK, TAROT_CARDS, tarotName, tarotPoster, tarotVideo } from "./tarot_cards.js";
import { createVideoHub } from "./video_hub.js";

const LEVEL_KEY = "rezero-memory-level";
const BEST_KEY = "rezero-memory-best";

/** Jogo da memória com as cartas de tarô animadas. */
export function createMemoryGame({ root, showResult }) {
  const board = root.querySelector("#memory-board");
  const movesEl = root.querySelector("#mem-moves");
  const timeEl = root.querySelector("#mem-time");
  const pairsEl = root.querySelector("#mem-pairs");
  const bestEl = root.querySelector("#mem-best");
  const levelButtons = root.querySelectorAll("[data-level]");
  const restartBtn = root.querySelector("#mem-restart");

  const hub = createVideoHub();
  const animated = !prefersReducedMotion();

  let level = MEMORY_LEVELS[readJSON(LEVEL_KEY)] ? readJSON(LEVEL_KEY) : "easy";
  let state = null;
  let cardEls = [];
  let startedAt = 0;
  let elapsedBefore = 0;
  let timer = null;
  let visible = false;
  let round = 0;

  const bests = () => readJSON(BEST_KEY) || {};

  function seconds() {
    return elapsedBefore + (startedAt ? (Date.now() - startedAt) / 1000 : 0);
  }

  function startTimer() {
    if (timer || !startedAt) return;
    timer = setInterval(() => {
      timeEl.textContent = formatTime(seconds());
    }, 250);
  }

  function stopTimer() {
    clearInterval(timer);
    timer = null;
  }

  function pauseTimer() {
    if (startedAt) {
      elapsedBefore = seconds();
      startedAt = 0;
    }
    stopTimer();
  }

  function updateStats() {
    const total = state ? state.cards.length / 2 : MEMORY_LEVELS[level].pairs;
    movesEl.textContent = state ? state.moves : 0;
    pairsEl.textContent = `${state ? state.matches : 0}/${total}`;
    timeEl.textContent = formatTime(seconds());
    const best = bests()[level];
    bestEl.textContent = best ? `${best.moves} · ${formatTime(best.seconds)}` : "—";
    replayAnimation(movesEl, "bump");
  }

  function paintLevels() {
    levelButtons.forEach((btn) => {
      const on = btn.dataset.level === level;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  /** Só toca o vídeo da face que está virada para cima. */
  function paintCard(card) {
    const el = cardEls[card.id];
    if (!el) return;
    const faceUp = card.flipped || card.matched;
    el.classList.toggle("flipped", faceUp);
    el.setAttribute("aria-label", faceUp ? tarotName(card.name, getLang()) : "?");
    if (!animated) return;
    const front = el.querySelector(".mem-front canvas");
    const back = el.querySelector(".mem-back canvas");
    hub.setActive(front, faceUp);
    // O verso continua visível até a carta girar metade do caminho.
    if (faceUp) setTimeout(() => card.flipped && hub.setActive(back, false), 300);
    else hub.setActive(back, true);
  }

  function face(kind, id) {
    const video = animated ? `<canvas aria-hidden="true"></canvas>` : "";
    return `<span class="mem-face mem-${kind}"><img src="${tarotPoster(id)}" alt="" draggable="false">${video}</span>`;
  }

  async function newGame() {
    const myRound = ++round;
    pauseTimer();
    elapsedBefore = 0;
    state = null;
    hub.clear();
    paintLevels();
    const { pairs, columns } = MEMORY_LEVELS[level];
    board.style.setProperty("--columns", columns);
    board.innerHTML = `<div class="memory-loading"><span class="spinner"></span><span data-note="preparing">${t("preparing")}</span></div>`;
    updateStats();

    const chosen = shuffle(TAROT_CARDS).slice(0, pairs).map((card) => card.id);
    // As imagens paradas são pequenas: com elas prontas a carta nunca aparece vazia.
    await preloadImages([TAROT_BACK, ...chosen].map(tarotPoster));
    if (myRound !== round) return;

    state = createMemoryState(buildDeck(chosen));
    board.innerHTML = "";
    cardEls = [];
    state.cards.forEach((card, i) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "mem-card deal";
      el.style.setProperty("--i", i);
      el.innerHTML = `<span class="mem-inner">${face("back", TAROT_BACK)}${face("front", card.name)}</span>`;
      el.addEventListener("click", () => onFlip(card.id));
      board.appendChild(el);
      cardEls[card.id] = el;
      if (animated) {
        hub.attach(el.querySelector(".mem-back canvas"), tarotVideo(TAROT_BACK));
        hub.attach(el.querySelector(".mem-front canvas"), tarotVideo(card.name));
      }
      paintCard(card);
    });
    if (!visible) hub.pause();
    updateStats();
  }

  function onFlip(id) {
    if (!state) return;
    const result = flipCard(state, id);
    if (result.type === "ignored") return;
    if (!startedAt) {
      startedAt = Date.now();
      startTimer();
    }
    paintCard(state.cards[id]);

    if (result.type === "first") return;
    updateStats();
    const pairEls = result.cards.map((card) => cardEls[card.id]);

    if (result.type === "mismatch") {
      setTimeout(() => pairEls.forEach((card) => replayAnimation(card, "shake")), 450);
      setTimeout(() => {
        hideMismatch(state).forEach((card) => {
          cardEls[card.id].classList.remove("shake");
          paintCard(card);
        });
      }, 1150);
      return;
    }

    pairEls.forEach((card) => setTimeout(() => card.classList.add("matched"), 350));
    if (result.type === "win") finish();
  }

  function finish() {
    const secs = Math.floor(seconds());
    pauseTimer();
    const pairs = state.cards.length / 2;
    const score = { moves: state.moves, seconds: secs };
    const all = bests();
    const record = isBetterScore(score, all[level]);
    if (record) {
      all[level] = score;
      writeJSON(BEST_KEY, all);
    }
    updateStats();
    setTimeout(() => {
      board.classList.add("celebrate");
      confetti();
      showResult({
        title: t("memoryWin"),
        subtitle: format("memoryResult", { moves: state.moves, time: formatTime(secs) }),
        stars: rateStars(state.moves, pairs),
        badge: record ? t("newRecord") : "",
        images: [...new Set(state.cards.map((c) => c.name))].slice(0, 6).map(tarotPoster),
        onAgain: newGame,
      });
      setTimeout(() => board.classList.remove("celebrate"), 1200);
    }, 700);
  }

  levelButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.level === level && state) return;
      level = btn.dataset.level;
      writeJSON(LEVEL_KEY, level);
      newGame();
    });
  });
  restartBtn.addEventListener("click", newGame);

  // Aba do navegador em segundo plano: para os vídeos.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hub.pause();
    else if (visible) hub.resume();
  });

  return {
    show() {
      visible = true;
      hub.resume();
      if (!state) newGame();
      else if (elapsedBefore && state.matches < state.cards.length / 2) {
        startedAt = Date.now();
        startTimer();
      }
    },
    hide() {
      visible = false;
      pauseTimer();
      hub.pause();
    },
    // As cartas de tarô não dependem do modo anime/completo.
    poolChanged() {},
    applyI18n() {
      const note = board.querySelector("[data-note]");
      if (note) note.textContent = t(note.dataset.note);
      state?.cards.forEach(paintCard);
    },
  };
}
