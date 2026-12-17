import { CharacterData } from "./character_data.js";
import { confetti, preloadImages, replayAnimation } from "./effects.js";
import { format, getLang, getMode, setLang, setMode, t } from "./i18n.js";
import { createMemoryGame } from "./memory_game.js";
import { createPicker } from "./picker.js";
import { createRevealGame } from "./reveal_game.js";
import { readJSON, writeJSON } from "./storage.js";

const GAME_KEY = "rezero-game";
const GAMES = ["classic", "reveal", "memory"];
const COLUMN_KEYS = [
  "colCharacter",
  "colGender",
  "colRace",
  "colHeight",
  "colStatus",
  "colAge",
  "colAffiliation",
  "colAffinity",
  "colProtection",
  "colAuthority",
];

const classicView = document.getElementById("view-classic");
const guessbox = classicView.querySelector(".guessbox");
const searchInp = guessbox.querySelector("input");
const btnHint = document.getElementById("btn-hint");
const hintDisplay = document.getElementById("hint-display");
const charCountDiv = document.getElementById("char-count");
const winPopup = document.getElementById("win-popup");

let characters = [];
let answer;
let alreadyChosen = [];
let uiPhase = "loading";
let popupMode = null;
let guessing = false;
let countdownTimer = null;
let currentGame = GAMES.includes(readJSON(GAME_KEY)) ? readJSON(GAME_KEY) : "classic";

const CD = new CharacterData();

const picker = createPicker({
  input: searchInp,
  list: guessbox.querySelector(".options"),
  root: guessbox,
  getNames: () => characters.filter((name) => !alreadyChosen.includes(name)),
  imageFor: (name) => CD.imageUrl(name, 120),
  onPick: makeGuess,
});

const games = {
  reveal: createRevealGame({
    root: document.getElementById("view-reveal"),
    CD,
    getPool: () => characters,
  }),
  memory: createMemoryGame({
    root: document.getElementById("view-memory"),
    CD,
    getPool: () => characters,
    showResult,
  }),
};

/* ---------- carregamento ---------- */

async function loadRound() {
  characters = await CD.getPlayableCharacters();
  if (charCountDiv) charCountDiv.textContent = format("count", { n: characters.length });

  // Hoje e ontem chegam juntos, não um depois do outro.
  const [todayName, yesterdayName] = await Promise.all([
    CD.getDailyCharacter(),
    CD.getYesterdayCharacter(),
  ]);
  const [todayStats, yesterdayStats] = await Promise.all([
    CD.loadCharacterStats(todayName),
    CD.loadCharacterStats(yesterdayName).catch(() => null),
  ]);
  answer = todayStats;
  updateHintButton();
  displayYesterdayCharacter(yesterdayStats);
  picker.render();
  uiPhase = "ready";
  searchInp.placeholder = t("typeName");
  picker.setEnabled(true);
  games.reveal.poolChanged();
  games.memory.poolChanged();
}

async function boot() {
  applyI18n();
  selectGame(currentGame, { instant: true });
  picker.setEnabled(false);
  searchInp.placeholder = t("loading");
  try {
    await loadRound();
    if (btnHint) btnHint.onclick = () => revealHint();
    startCountdown();
    activeGame()?.show();
  } catch (error) {
    console.error("Erro ao carregar dados da Wiki:", error);
    uiPhase = "error";
    searchInp.placeholder = t("loadError");
  } finally {
    hideLoader();
  }
}

function hideLoader() {
  performance.mark?.("rezero-ready");
  const loader = document.getElementById("loading-overlay");
  if (!loader) return;
  loader.classList.add("done");
  setTimeout(() => (loader.style.display = "none"), 500);
}

function showLoader() {
  const loader = document.getElementById("loading-overlay");
  if (!loader) return;
  loader.style.display = "flex";
  loader.classList.remove("done");
}

/* ---------- abas de modo de jogo ---------- */

function activeGame() {
  return games[currentGame];
}

function moveTabIndicator() {
  const tabs = document.querySelector(".game-tabs");
  const active = tabs?.querySelector(".game-tab.active");
  const bar = tabs?.querySelector(".tab-indicator");
  if (!active || !bar) return;
  bar.style.width = `${active.offsetWidth}px`;
  bar.style.transform = `translateX(${active.offsetLeft}px)`;
}

function selectGame(next, { instant = false } = {}) {
  if (!GAMES.includes(next)) return;
  const previous = currentGame;
  if (previous !== next) activeGame()?.hide();
  currentGame = next;
  writeJSON(GAME_KEY, next);
  document.querySelectorAll(".game-tab").forEach((tab) => {
    const on = tab.dataset.game === next;
    tab.classList.toggle("active", on);
    tab.setAttribute("aria-selected", on ? "true" : "false");
  });
  document.querySelectorAll(".game-view").forEach((view) => {
    const on = view.id === `view-${next}`;
    view.hidden = !on;
    if (on && !instant) replayAnimation(view, "enter");
  });
  // O contador e o personagem de ontem só fazem sentido no clássico.
  document.querySelector(".game").hidden = next !== "classic";
  moveTabIndicator();
  if (uiPhase === "ready" && (previous !== next || instant)) activeGame()?.show();
}

document.querySelectorAll(".game-tab").forEach((tab) => {
  tab.addEventListener("click", () => selectGame(tab.dataset.game));
});
window.addEventListener("resize", moveTabIndicator);

/* ---------- modo clássico ---------- */

function displayYesterdayCharacter(stats) {
  const row = document.getElementById("yesterday-row");
  if (stats && row) {
    document.getElementById("yesterday-img").src = CD.imageUrl(stats.Character, 120);
    document.getElementById("yesterday-name").textContent = stats.Character;
    row.style.display = "flex";
  }
}

function startCountdown() {
  if (countdownTimer) return;
  const hoursEl = document.getElementById("hours");
  const minutesEl = document.getElementById("minutes");
  const secondsEl = document.getElementById("seconds");
  function update() {
    const now = new Date();
    const tomorrow = new Date();
    tomorrow.setHours(24, 0, 0, 0);
    const diff = tomorrow - now;
    if (diff <= 0) {
      location.reload();
      return;
    }
    hoursEl.textContent = String(Math.floor(diff / 3600000)).padStart(2, "0");
    minutesEl.textContent = String(Math.floor((diff % 3600000) / 60000)).padStart(2, "0");
    secondsEl.textContent = String(Math.floor((diff % 60000) / 1000)).padStart(2, "0");
  }
  update();
  countdownTimer = setInterval(update, 1000);
}

/** Cada dica libera com 3, 6 e 9 chutes; o jogador escolhe quando abrir. */
const HINT_UNLOCKS = [3, 6, 9];
let hintsRevealed = 0;

const escapeHTML = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const hasValue = (v) => v && v !== "N/A" && v !== t("unknown");

/** "Volume 7 (retrospectiva)<br>Ex Volume 2" vira uma lista com a observação em etiqueta. */
function hintEntries(value) {
  return value
    .split(/<br\s*\/?>/i)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const tags = [...line.matchAll(/\(([^()]*)\)/g)].map((m) => m[1]);
      const main = line.replace(/\([^()]*\)/g, "").trim();
      return `<li><span class="hint-main">${escapeHTML(main)}</span>${tags
        .map((tag) => `<span class="hint-tag">${escapeHTML(tag)}</span>`)
        .join("")}</li>`;
    })
    .join("");
}

/** Lista separada por vírgula vira etiquetas. Ignora vírgula dentro de parênteses. */
function hintChips(value) {
  return value
    .replace(/<br\s*\/?>/gi, ",")
    .split(/,(?![^()]*\))/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => `<span class="hint-chip">${escapeHTML(s)}</span>`)
    .join("");
}

function hintRow(label, body, kind = "list") {
  return `<div class="hint-row"><span class="hint-label">${escapeHTML(label)}</span>${
    kind === "chips" ? `<div class="hint-chips">${body}</div>` : `<ul class="hint-values">${body}</ul>`
  }</div>`;
}

/** Monta o conteúdo da dica de número n (1, 2 ou 3). */
function hintBlock(n) {
  const rows = [];
  if (n === 1) {
    const ln = hasValue(answer.DebutLN) ? hintRow("Light Novel", hintEntries(answer.DebutLN)) : "";
    const anime = hasValue(answer.DebutAnime) ? hintRow("Anime", hintEntries(answer.DebutAnime)) : "";
    // No modo anime a estreia no anime é a que a pessoa conhece: vem primeiro.
    rows.push(...(getMode() === "anime" ? [anime, ln] : [ln, anime]));
    if (!ln && !anime) rows.push(hintRow(t("hintDebut"), `<li><span class="hint-main">${t("unknown")}</span></li>`));
  } else if (n === 2) {
    const hair = hasValue(answer.HairColor) ? answer.HairColor : t("unknown");
    rows.push(hintRow(t("hintHair"), hintEntries(hair)));
  } else {
    if (hasValue(answer.Afiliation)) rows.push(hintRow(t("hintAffiliation"), hintChips(answer.Afiliation), "chips"));
    else if (hasValue(answer.Occupation)) rows.push(hintRow(t("hintJob"), hintChips(answer.Occupation), "chips"));
    else if (hasValue(answer.Equipment)) rows.push(hintRow(t("hintGear"), hintChips(answer.Equipment), "chips"));
    else rows.push(hintRow(t("hintExtra"), `<li><span class="hint-main">${t("unknown")}</span></li>`));
  }
  return `<section class="hint-block" style="--i:${n}"><span class="hint-number">${n}</span><div class="hint-body">${rows.join("")}</div></section>`;
}

function renderHints({ animateLast = false } = {}) {
  if (!hintDisplay || !answer) return;
  hintDisplay.hidden = hintsRevealed === 0;
  hintDisplay.style.display = hintsRevealed ? "block" : "none";
  hintDisplay.innerHTML = Array.from({ length: hintsRevealed }, (_, i) => hintBlock(i + 1)).join("");
  if (animateLast) replayAnimation(hintDisplay.lastElementChild, "reveal-in");
  updateHintButton();
}

/** O botão fica visível desde o começo e mostra quantos chutes faltam para a próxima dica. */
function updateHintButton() {
  if (!btnHint) return;
  // Some depois que a rodada acaba (vitória ou derrota).
  if (!answer || popupMode || hintsRevealed >= HINT_UNLOCKS.length) {
    btnHint.style.display = "none";
    return;
  }
  btnHint.style.display = "";
  const need = HINT_UNLOCKS[hintsRevealed];
  const missing = need - alreadyChosen.length;
  const label = btnHint.querySelector(".hint-btn-label");
  const step = btnHint.querySelector(".hint-btn-step");
  const wasLocked = btnHint.disabled;
  btnHint.disabled = missing > 0;
  btnHint.classList.toggle("locked", missing > 0);
  label.textContent =
    missing > 0 ? format(missing === 1 ? "hintInOne" : "hintIn", { n: missing }) : t("revealHint");
  step.textContent = `${hintsRevealed + 1}/${HINT_UNLOCKS.length}`;
  if (wasLocked && missing <= 0) replayAnimation(btnHint, "pop");
}

function revealHint() {
  if (!answer || hintsRevealed >= HINT_UNLOCKS.length) return;
  if (alreadyChosen.length < HINT_UNLOCKS[hintsRevealed]) return;
  hintsRevealed++;
  renderHints({ animateLast: true });
}

async function makeGuess(name) {
  if (guessing || !answer || alreadyChosen.length >= 10 || alreadyChosen.includes(name)) return;
  guessing = true;
  try {
    // A foto começa a baixar junto com os dados; espera um pouco por ela antes de virar o quadro.
    const photo = preloadImages([CD.imageUrl(name, 400)]);
    const stats = await CD.loadCharacterStats(name);
    await Promise.race([photo, new Promise((resolve) => setTimeout(resolve, 1200))]);
    if (!stats) return;
    alreadyChosen.push(name);
    picker.remove(name);
    updateHintButton();
    const result = await CD.characterGuess(answer.Character, name);
    renderGuessResult(result, stats);
    if (alreadyChosen.length >= 10 && result.Guess !== "correct") {
      setTimeout(triggerLose, 1100);
    }
  } finally {
    guessing = false;
  }
}

function openPopup() {
  winPopup.style.display = "flex";
  replayAnimation(winPopup, "open");
  guessbox.style.display = "none";
  updateHintButton();
}

function triggerLose() {
  popupMode = "lose";
  winPopup.classList.add("lose");
  winPopup.querySelector(".win-answer-text").textContent = t("youLost");
  winPopup.querySelector(".win-answer-name").textContent = answer.Character;
  winPopup.querySelector("#win-char-img").src = answer.Image;
  applyTries(alreadyChosen.length);
  openPopup();
}

function triggerWin(stats) {
  popupMode = "win";
  winPopup.classList.remove("lose");
  document.getElementById("win-char-img").src = stats.Image;
  document.getElementById("win-char-name").textContent = stats.Character;
  applyTries(alreadyChosen.length);
  document.querySelector(".win-answer-text").textContent = t("youGuessed");
  openPopup();
  confetti();
}

function renderGuessResult(res, stats, opts = {}) {
  const container = document.querySelector(".user-answer");
  if (!container) return;
  const row = document.createElement("div");
  row.className = "square-container guess-row";
  if (opts.instant) row.classList.add("instant");
  const data = [
    { type: "img", val: stats.Image, charName: stats.Character, status: res.Guess },
    { status: res.Gender, val: stats.Gender },
    { status: res.Race, val: stats.Race },
    { status: res.HeightArrow === "correct" ? "correct" : "incorrect", val: stats.Height + "cm", arrow: res.HeightArrow },
    { status: res.Status, val: stats.Status },
    { status: res.AgeArrow === "correct" ? "correct" : "incorrect", val: stats.Age, arrow: res.AgeArrow },
    { status: res.Afiliation, val: stats.Afiliation },
    { status: res.Elemental, val: stats.Elemental },
    { status: res.Protection, val: stats.Protection },
    { status: res.Authority, val: stats.Authority },
  ];
  data.forEach((item, i) => {
    const square = document.createElement("div");
    const arrowClass = item.arrow && item.arrow !== "correct" ? `square-${item.arrow}` : "";
    square.className = `square square-answer-tile tile-flip guess-${item.status || "none"} ${arrowClass}`;
    square.style.setProperty("--i", i);
    // No celular não há linha de cabeçalho: cada quadro mostra o nome do atributo.
    square.dataset.label = t(COLUMN_KEYS[i]);
    const isUnknown = item.val === "0" || item.val === "0cm" || item.val === t("unknown");
    const content = isUnknown ? t("unknown") : item.val;
    if (item.type === "img") {
      const firstName = item.charName.split(" ")[0];
      square.innerHTML = `<div class="square-content"><img alt="" decoding="async"><span class="char-name-overlay"></span><span class="char-full-name"></span></div>`;
      square.querySelector(".char-name-overlay").textContent = firstName;
      square.querySelector(".char-full-name").textContent = item.charName;
      // A foto entra com fade quando chega, em vez de mostrar um quadrado preto.
      const img = square.querySelector("img");
      const show = () => img.classList.add("loaded");
      img.addEventListener("load", show, { once: true });
      img.src = item.val;
      if (img.complete && img.naturalWidth) show();
    } else {
      square.innerHTML = `<div class="square-content">${content}</div>`;
    }
    row.appendChild(square);
  });
  container.prepend(row);
  if (res.Guess === "correct") {
    row.classList.add("winner");
    if (opts.celebrate !== false) setTimeout(() => triggerWin(stats), 1100);
  }
}

function resetRound() {
  alreadyChosen = [];
  popupMode = null;
  const box = document.querySelector(".user-answer");
  if (box) box.innerHTML = "";
  hintsRevealed = 0;
  renderHints();
  guessbox.style.display = "";
  winPopup.style.display = "none";
  searchInp.value = "";
  picker.close();
}

async function changeMode(next) {
  if (next === getMode()) return;
  setMode(next);
  applyI18n();
  showLoader();
  uiPhase = "loading";
  picker.setEnabled(false);
  searchInp.placeholder = t("loading");
  try {
    resetRound();
    await loadRound();
  } catch (error) {
    console.error("Erro ao trocar o modo:", error);
    uiPhase = "error";
    searchInp.placeholder = t("loadError");
  } finally {
    hideLoader();
  }
}

document.querySelectorAll(".mode-btn").forEach((btn) => {
  btn.onclick = () => changeMode(btn.dataset.mode);
});

document.getElementById("btn-close").addEventListener("click", () => {
  winPopup.style.display = "none";
});

/* ---------- resultado dos modos novos ---------- */

function showResult({ title, subtitle, stars = 0, badge = "", images = [], onAgain }) {
  const popup = document.getElementById("result-popup");
  popup.querySelector(".result-title").textContent = title;
  popup.querySelector(".result-sub").textContent = subtitle;
  popup.querySelector(".result-badge").textContent = badge;
  popup.querySelector(".result-badge").hidden = !badge;
  popup.querySelector(".result-stars").innerHTML = [1, 2, 3]
    .map((n) => `<span class="star ${n <= stars ? "on" : ""}" style="--i:${n}">★</span>`)
    .join("");
  popup.querySelector(".result-gallery").innerHTML = images
    .map((src, i) => `<img src="${src}" alt="" style="--i:${i}">`)
    .join("");
  const again = popup.querySelector("#result-again");
  again.onclick = () => {
    popup.style.display = "none";
    onAgain?.();
  };
  popup.style.display = "flex";
  replayAnimation(popup, "open");
}

document.getElementById("result-close").addEventListener("click", () => {
  document.getElementById("result-popup").style.display = "none";
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  document.querySelectorAll(".win-screen-overlay").forEach((el) => (el.style.display = "none"));
});

/* ---------- idioma ---------- */

function applyTries(count) {
  const line = document.querySelector(".nb-trys");
  if (!line) return;
  line.innerHTML = format("tries", { n: `<span id="try-count">${count}</span>` });
}

function applyI18n() {
  document.documentElement.lang = getLang() === "en" ? "en" : "pt-BR";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    if (el.classList.contains("win-answer-text")) return;
    el.textContent = t(el.dataset.i18n);
  });
  if (popupMode === "win") document.querySelector(".win-answer-text").textContent = t("youGuessed");
  if (popupMode === "lose") document.querySelector(".win-answer-text").textContent = t("youLost");
  const tryCount = document.getElementById("try-count");
  applyTries(tryCount ? tryCount.textContent : 0);
  if (charCountDiv && characters.length) {
    charCountDiv.textContent = format("count", { n: characters.length });
  }
  if (uiPhase === "loading") searchInp.placeholder = t("loading");
  else if (uiPhase === "error") searchInp.placeholder = t("loadError");
  else searchInp.placeholder = t("typeName");
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    const active = btn.dataset.lang === getLang();
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    const active = btn.dataset.mode === getMode();
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  games.reveal.applyI18n();
  games.memory.applyI18n();
  moveTabIndicator();
}

async function changeLanguage(next) {
  if (next === getLang()) return;
  setLang(next);
  applyI18n();
  if (!answer) return;
  const names = alreadyChosen.slice();
  answer = await CD.loadCharacterStats(answer.Character);
  const box = document.querySelector(".user-answer");
  if (box) box.innerHTML = "";
  for (const name of names) {
    const stats = await CD.loadCharacterStats(name);
    const result = await CD.characterGuess(answer.Character, name);
    renderGuessResult(result, stats, { celebrate: false, instant: true });
  }
  renderHints();
}

document.querySelectorAll(".lang-btn").forEach((btn) => {
  btn.onclick = () => changeLanguage(btn.dataset.lang);
});

boot();
