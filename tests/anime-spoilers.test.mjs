import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ANIME_SAFE_STATUS } from "../javascript/anime_spoilers.js";
import { CharacterData } from "../javascript/character_data.js";
import { setLang, setMode } from "../javascript/i18n.js";

function withWiki(cd, name, status) {
  cd.fieldsCache.set(name, { Gender: "Female", Race: "Human", Status: status });
}

describe("modo anime sem spoiler", () => {
  it("a Priscilla aparece viva no modo anime e morta no completo", async () => {
    setLang("pt");
    const cd = new CharacterData();
    withWiki(cd, "Priscilla Barielle", "Deceased");

    setMode("anime");
    assert.equal((await cd.loadCharacterStats("Priscilla Barielle")).Status, "Vivo");
    setMode("complete");
    assert.equal((await cd.loadCharacterStats("Priscilla Barielle")).Status, "Morto");
  });

  it("no modo anime, chutar alguém vivo acerta o status de quem morre depois", async () => {
    setLang("pt");
    setMode("anime");
    const cd = new CharacterData();
    withWiki(cd, "Priscilla Barielle", "Deceased");
    withWiki(cd, "Emilia", "Alive");
    const result = await cd.characterGuess("Priscilla Barielle", "Emilia");
    assert.equal(result.Status, "correct");
    setMode("complete");
    const spoiler = await new CharacterData();
    withWiki(spoiler, "Priscilla Barielle", "Deceased");
    withWiki(spoiler, "Emilia", "Alive");
    assert.equal((await spoiler.characterGuess("Priscilla Barielle", "Emilia")).Status, "incorrect");
  });

  it("todo status seguro tem tradução em português", async () => {
    setLang("pt");
    setMode("anime");
    const cd = new CharacterData();
    for (const name of Object.keys(ANIME_SAFE_STATUS)) {
      withWiki(cd, name, "Deceased");
      const { Status } = await cd.loadCharacterStats(name);
      assert.doesNotMatch(Status, /\b(Alive|Deceased|Unknown|sealed|soul|body)\b/, `${name}: ${Status}`);
    }
    setMode("complete");
  });

  it("quem não está na lista mantém o status da wiki no modo anime", async () => {
    setLang("pt");
    setMode("anime");
    const cd = new CharacterData();
    withWiki(cd, "Petelgeuse Romanée-Conti", "Deceased");
    assert.equal((await cd.loadCharacterStats("Petelgeuse Romanée-Conti")).Status, "Morto");
    setMode("complete");
  });
});
