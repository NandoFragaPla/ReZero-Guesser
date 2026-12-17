import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { describe, it } from "node:test";
import { MEMORY_LEVELS } from "../javascript/memory_logic.js";
import { TAROT_BACK, TAROT_CARDS, tarotName, tarotPoster, tarotVideo } from "../javascript/tarot_cards.js";

const root = new URL("../", import.meta.url);

describe("cartas de tarô", () => {
  it("tem os 22 arcanos maiores, sem repetir", () => {
    assert.equal(TAROT_CARDS.length, 22);
    assert.equal(new Set(TAROT_CARDS.map((c) => c.id)).size, 22);
  });

  it("toda carta e o verso têm vídeo leve e imagem parada", () => {
    for (const id of [TAROT_BACK, ...TAROT_CARDS.map((c) => c.id)]) {
      for (const path of [tarotVideo(id), tarotPoster(id)]) {
        const file = new URL(path, root);
        assert.ok(existsSync(file), `falta ${path}`);
        assert.ok(statSync(file).size < 3 * 1024 * 1024, `${path} está pesado demais para a web`);
      }
    }
  });

  it("nenhuma imagem parada saiu de um quadro preto", () => {
    // Uma carta toda preta comprime para quase nada; as boas passam de 15 KB.
    for (const id of [TAROT_BACK, ...TAROT_CARDS.map((c) => c.id)]) {
      const size = statSync(new URL(tarotPoster(id), root)).size;
      assert.ok(size > 8 * 1024, `${tarotPoster(id)} parece vazia (${size} bytes)`);
    }
  });

  it("o nível mais difícil cabe no baralho", () => {
    const most = Math.max(...Object.values(MEMORY_LEVELS).map((l) => l.pairs));
    assert.ok(most <= TAROT_CARDS.length);
  });

  it("dá o nome da carta no idioma escolhido", () => {
    assert.equal(tarotName("13-death", "pt"), "A Morte");
    assert.equal(tarotName("13-death", "en"), "Death");
  });
});
