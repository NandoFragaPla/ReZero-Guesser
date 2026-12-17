import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CharacterData, FALLBACK_IMAGE } from "../javascript/character_data.js";
import {
  buildDeck,
  createMemoryState,
  flipCard,
  hideMismatch,
  isBetterScore,
  pickMemoryCharacters,
  rateStars,
} from "../javascript/memory_logic.js";
import { matchRank, normalizeName } from "../javascript/picker.js";
import { revealStage, REVEAL_CHANCES } from "../javascript/reveal_game.js";
import { mapLimit } from "../javascript/storage.js";

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe("jogo da memória", () => {
  it("monta um baralho com cada personagem duas vezes", () => {
    const deck = buildDeck(["Emilia", "Rem", "Ram"], seeded(3));
    assert.equal(deck.length, 6);
    for (const name of ["Emilia", "Rem", "Ram"]) {
      assert.equal(deck.filter((c) => c.name === name).length, 2);
    }
    assert.deepEqual(deck.map((c) => c.id), [0, 1, 2, 3, 4, 5]);
  });

  it("não sorteia dois personagens com a mesma foto", () => {
    const images = { A: "x", B: "x", C: "y", D: "z", E: null };
    const picked = pickMemoryCharacters(Object.keys(images), (n) => images[n], 3, seeded(7));
    assert.equal(picked.length, 3);
    assert.equal(new Set(picked.map((n) => images[n])).size, 3);
    assert.ok(!picked.includes("E"));
  });

  it("acerta par, erra par, trava e termina", () => {
    const deck = ["Emilia", "Rem", "Emilia", "Rem"].map((name, id) => ({ id, name, flipped: false, matched: false }));
    const state = createMemoryState(deck);

    assert.equal(flipCard(state, 0).type, "first");
    assert.equal(flipCard(state, 0).type, "ignored", "a mesma carta não conta duas vezes");
    assert.equal(flipCard(state, 1).type, "mismatch");
    assert.equal(flipCard(state, 2).type, "ignored", "com o par errado aberto, o tabuleiro trava");
    assert.equal(state.moves, 1);

    const hidden = hideMismatch(state);
    assert.deepEqual(hidden.map((c) => c.id), [0, 1]);
    assert.equal(state.cards[0].flipped, false);

    flipCard(state, 0);
    assert.equal(flipCard(state, 2).type, "match");
    flipCard(state, 1);
    assert.equal(flipCard(state, 3).type, "win");
    assert.equal(state.moves, 3);
    assert.equal(flipCard(state, 0).type, "ignored", "carta já encontrada não vira de novo");
  });

  it("dá estrelas pelas jogadas e compara recordes", () => {
    assert.equal(rateStars(6, 6), 3);
    assert.equal(rateStars(9, 6), 3);
    assert.equal(rateStars(14, 6), 2);
    assert.equal(rateStars(30, 6), 1);
    assert.equal(isBetterScore({ moves: 8, seconds: 40 }, null), true);
    assert.equal(isBetterScore({ moves: 8, seconds: 40 }, { moves: 9, seconds: 10 }), true);
    assert.equal(isBetterScore({ moves: 8, seconds: 40 }, { moves: 8, seconds: 30 }), false);
  });
});

describe("busca de personagem", () => {
  it("ignora acento e caixa", () => {
    assert.equal(normalizeName("  Émília "), "emilia");
    assert.equal(matchRank("Emília", "emi"), 0);
  });

  it("prioriza começo do nome, depois começo de palavra, depois o resto", () => {
    assert.equal(matchRank("Natsuki Subaru", "nat"), 0);
    assert.equal(matchRank("Natsuki Subaru", "sub"), 1);
    assert.equal(matchRank("Natsuki Subaru", "bar"), 2);
    assert.equal(matchRank("Natsuki Subaru", "rem"), -1);
  });
});

describe("revelação", () => {
  it("cada erro deixa a imagem mais nítida e o fim mostra tudo", () => {
    let previous = revealStage(0);
    for (let i = 1; i < REVEAL_CHANCES; i++) {
      const stage = revealStage(i);
      assert.ok(stage.blur < previous.blur);
      assert.ok(stage.scale < previous.scale);
      previous = stage;
    }
    assert.deepEqual(revealStage(REVEAL_CHANCES), { blur: 0, scale: 1, gray: 0 });
    assert.deepEqual(revealStage(99), revealStage(REVEAL_CHANCES));
  });
});

describe("velocidade", () => {
  it("pede imagem reduzida à wiki em vez da original", () => {
    const cd = new CharacterData();
    cd.imageMap = { Rem: "https://static.wikia.nocookie.net/rezero/images/0/02/Rem_Anime.png", Nobody: FALLBACK_IMAGE };
    assert.equal(
      cd.imageUrl("Rem", 120),
      "https://static.wikia.nocookie.net/rezero/images/0/02/Rem_Anime.png/revision/latest/scale-to-width-down/120",
    );
    assert.equal(cd.imageUrl("Nobody"), FALLBACK_IMAGE);
    assert.equal(cd.imageUrl("Ninguém"), FALLBACK_IMAGE);
    assert.equal(cd.hasRealImage("Rem"), true);
    assert.equal(cd.hasRealImage("Nobody"), false);
  });

  it("guarda só os campos usados da página", () => {
    const cd = new CharacterData();
    const fields = cd.extractFields("|Gender = Female\n|Race = Half-Elf\n|Relatives = [[Fortuna]]\n}}");
    assert.deepEqual(fields, { Gender: "Female", Race: "Half-Elf" });
  });

  it("calcula os atributos a partir dos campos guardados, sem baixar a página", async () => {
    const cd = new CharacterData();
    cd.fetchJSON = async () => {
      throw new Error("não deveria ir à wiki");
    };
    cd.fieldsCache.set("Rem", { Gender: "Female", Height: "154 cm", Age: "17", Race: "Oni" });
    const stats = await cd.loadCharacterStats("Rem");
    assert.equal(stats.Height, "154");
    assert.equal(stats.Age, "17");
    assert.equal(stats.Race, "Oni");
  });

  it("roda no máximo N tarefas ao mesmo tempo e mantém a ordem", async () => {
    let running = 0;
    let peak = 0;
    const out = await mapLimit([5, 1, 4, 2, 3], 2, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, n));
      running--;
      return n * 10;
    });
    assert.deepEqual(out, [50, 10, 40, 20, 30]);
    assert.equal(peak, 2);
  });
});
