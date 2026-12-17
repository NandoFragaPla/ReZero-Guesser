import { confetti, preloadImages, replayAnimation } from "./effects.js";
import { format, t } from "./i18n.js";
import { shuffle } from "./memory_logic.js";
import { createPicker } from "./picker.js";
import { readNumber, writeJSON } from "./storage.js";

export const REVEAL_CHANCES = 6;
const BEST_KEY = "rezero-reveal-best";

/** Quanto a imagem aparece em cada etapa: mais erros, menos borrão e zoom. */
export function revealStage(misses) {
  const s = Math.min(Math.max(misses, 0), REVEAL_CHANCES);
  if (s >= REVEAL_CHANCES) return { blur: 0, scale: 1, gray: 0 };
  const blur = [18, 12, 8, 5, 2.5, 1][s];
  const scale = [2.8, 2.3, 1.9, 1.55, 1.25, 1.08][s];
  const gray = Math.max(0, 1 - s * 0.3);
  return { blur, scale, gray };
}

export function createRevealGame({ root, CD, getPool }) {
  const frame = root.querySelector(".reveal-frame");
  const img = root.querySelector("#reveal-img");
  const answerEl = root.querySelector(".reveal-answer");
  const heartsEl = root.querySelector("#reveal-hearts");
  const streakEl = root.querySelector("#reveal-streak");
  const bestEl = root.querySelector("#reveal-best");
  const missesEl = root.querySelector(".reveal-misses");
  const subEl = root.querySelector("#reveal-sub");
  const giveUpBtn = root.querySelector("#reveal-giveup");
  const nextBtn = root.querySelector("#reveal-next");
  const input = root.querySelector(".search input");

  let answer = null;
  let misses = [];
  let finished = false;
  let streak = 0;
  let best = readNumber(BEST_KEY, 0);
  let recent = [];
  let queued = null;
  let poolDirty = true;
  let started = false;

  const picker = createPicker({
    input,
    list: root.querySelector(".options"),
    root: root.querySelector(".guessbox"),
    getNames: () => getPool().filter((name) => !misses.includes(name)),
    imageFor: (name) => CD.imageUrl(name, 120),
    onPick: guess,
  });

  function candidates() {
    return getPool().filter((name) => CD.hasRealImage(name));
  }

  function draw() {
    const pool = candidates();
    if (!pool.length) return null;
    const fresh = pool.filter((name) => !recent.includes(name));
    const name = shuffle(fresh.length ? fresh : pool)[0];
    recent = [...recent, name].slice(-Math.min(20, Math.floor(pool.length / 2)));
    return name;
  }

  /** Já deixa a próxima imagem baixada enquanto a pessoa joga esta. */
  function queueNext() {
    queued = draw();
    if (queued) preloadImages([CD.imageUrl(queued, 800)]);
  }

  function paintStage() {
    const stage = finished ? revealStage(REVEAL_CHANCES) : revealStage(misses.length);
    frame.style.setProperty("--blur", `${stage.blur}px`);
    frame.style.setProperty("--scale", stage.scale);
    frame.style.setProperty("--gray", stage.gray);
    const left = REVEAL_CHANCES - misses.length;
    heartsEl.innerHTML = Array.from(
      { length: REVEAL_CHANCES },
      (_, i) => `<span class="heart ${i < left ? "" : "lost"}">♥</span>`,
    ).join("");
    streakEl.textContent = streak;
    bestEl.textContent = best;
  }

  async function newRound() {
    started = true;
    poolDirty = false;
    const name = queued && candidates().includes(queued) ? queued : draw();
    queued = null;
    answer = name;
    misses = [];
    finished = false;
    missesEl.innerHTML = "";
    answerEl.className = "reveal-answer";
    answerEl.textContent = "";
    frame.classList.remove("won", "lost", "shake");
    nextBtn.hidden = true;
    giveUpBtn.hidden = false;
    if (!answer) {
      img.removeAttribute("src");
      answerEl.textContent = t("notEnough");
      answerEl.classList.add("show");
      picker.setEnabled(false);
      return;
    }
    // Foco aleatório: cada rodada começa num pedaço diferente da imagem.
    frame.style.setProperty("--fx", `${30 + Math.random() * 40}%`);
    frame.style.setProperty("--fy", `${15 + Math.random() * 30}%`);
    frame.classList.add("loading");
    paintStage();
    const url = CD.imageUrl(answer, 800);
    await preloadImages([url]);
    if (answer !== name) return;
    img.src = url;
    frame.classList.remove("loading");
    replayAnimation(frame, "pop");
    picker.render();
    picker.setEnabled(true);
    queueNext();
  }

  function sameCharacter(a, b) {
    return a === b || (CD.imageMap[a] && CD.imageMap[a] === CD.imageMap[b]);
  }

  function guess(name) {
    if (finished || !answer) return;
    if (sameCharacter(name, answer)) {
      end(true);
      return;
    }
    misses.push(name);
    picker.remove(name);
    const chip = document.createElement("span");
    chip.className = "miss-chip";
    chip.innerHTML = `<img src="${CD.imageUrl(name, 80)}" alt="">`;
    chip.append(format("notIt", { name: name.split(" ")[0] }));
    missesEl.prepend(chip);
    replayAnimation(frame, "shake");
    if (misses.length >= REVEAL_CHANCES) end(false);
    else paintStage();
  }

  function end(won) {
    finished = true;
    picker.setEnabled(false);
    if (won) {
      streak++;
      if (streak > best) {
        best = streak;
        writeJSON(BEST_KEY, best);
      }
      confetti(60);
    } else {
      streak = 0;
    }
    frame.classList.add(won ? "won" : "lost");
    answerEl.textContent = format(won ? "revealWin" : "revealLose", { name: answer });
    answerEl.classList.add("show", won ? "good" : "bad");
    paintStage();
    replayAnimation(streakEl, "bump");
    giveUpBtn.hidden = true;
    nextBtn.hidden = false;
    nextBtn.focus({ preventScroll: true });
  }

  giveUpBtn.addEventListener("click", () => {
    if (!finished && answer) end(false);
  });
  nextBtn.addEventListener("click", newRound);

  return {
    show() {
      if (!started || poolDirty) newRound();
    },
    hide() {
      picker.close();
    },
    poolChanged() {
      poolDirty = true;
      queued = null;
      recent = [];
      if (started && root.offsetParent !== null) newRound();
    },
    applyI18n() {
      subEl.textContent = format("revealSub", { n: REVEAL_CHANCES });
      if (finished && answer) {
        answerEl.textContent = format(answerEl.classList.contains("good") ? "revealWin" : "revealLose", {
          name: answer,
        });
      }
      input.placeholder = t("typeName");
    },
  };
}
