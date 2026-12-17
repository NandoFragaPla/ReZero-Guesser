import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CharacterData } from "../javascript/character_data.js";
import { affiliationsMap } from "../javascript/character_afiliation_data.js";

describe("dicas em português", () => {
  const cd = new CharacterData();

  it("traduz volume, episódio e cor do exemplo", () => {
    assert.equal(cd.translateHint("Re:Zero Light Novel Volume 3", "debut"), "Volume 3");
    assert.equal(cd.translateHint("Episode 5", "debut"), "Episódio 5");
    assert.equal(cd.translateHint("Brown", "hair"), "Castanho");
  });

  it("traduz observações e mais de uma estreia", () => {
    assert.equal(
      cd.translateHint("Episode 27 (mentioned)<br>Episode 28 (actual)", "debut"),
      "Episódio 27 (mencionado)<br>Episódio 28 (aparição)",
    );
    assert.equal(
      cd.translateHint("Dark Green (most commonly seen)", "hair"),
      "Verde-escuro (aparência mais comum)",
    );
    assert.equal(
      cd.translateHint("Grey (current)<br>Chestnut Brown (past)", "hair"),
      "Cinza (atual)<br>Castanho (passado)",
    );
  });

  it("distingue light novel, Ex e Tanpenshuu", () => {
    assert.equal(cd.translateHint("Re:Zero Ex Light Novel Volume 5", "debut"), "Ex, volume 5");
    assert.equal(
      cd.translateHint("Re:Zero Tanpenshuu Volume 10", "debut"),
      "Tanpenshuu, volume 10",
    );
    assert.equal(cd.translateHint("Arc 6 (mentioned)", "debut"), "Arco 6 (mencionado)");
    assert.equal(
      cd.translateHint("Petra's Emilia Camp Struggle / Page 3 (side story)", "debut"),
      "Petra's Emilia Camp Struggle / Página 3 (história paralela)",
    );
  });

  it("usa o texto do link da wiki, sem 'Volume 2|Volume 2'", () => {
    assert.equal(cd.translateHint("[[Re:Zero Light Novel Volume 2|Volume 2]]", "debut"), "Volume 2");
    assert.equal(
      cd.translateHint("[[Re:Zero Ex Light Novel Volume 4|Ex Volume 4]] (side story)<br>[[Episode 42]] (flashback)", "debut"),
      "Ex, volume 4 (história paralela)<br>Episódio 42 (retrospectiva)",
    );
    assert.equal(
      cd.translateHint("[[Sword Demon Battle Ballad: Curtain's Close]]", "debut"),
      "Sword Demon Battle Ballad: Curtain's Close",
    );
  });

  it("separa dois títulos na mesma linha e traduz observações compostas", () => {
    assert.equal(
      cd.translateHint("[[Encyclopedia]] (shop special) [[Bonds of Ice]] (side story volume)", "debut"),
      "Encyclopedia (brinde de loja)<br>Bonds of Ice (volume de histórias paralelas)",
    );
    assert.equal(cd.translateHint("[[Episode 11]] (cameo, flashback)", "debut"), "Episódio 11 (participação, retrospectiva)");
    assert.equal(cd.translateHint("Blue (anime/current)", "hair"), "Azul (anime/atual)");
  });

  it("traduz cores compostas", () => {
    assert.equal(cd.translateHint("Light Grey and White", "hair"), "Cinza-claro e branco");
    assert.equal(cd.translateHint("Reddish Brown", "hair"), "Castanho-avermelhado");
    assert.equal(cd.translateHint("Black (natural)<br>Pink (dyed)", "hair"), "Preto (natural)<br>Rosa (tingido)");
    assert.equal(cd.translateHint("Red (as Lumera)", "hair"), "Vermelho (como Lumera)");
  });

  it("mantém N/A e desconhecido", () => {
    assert.equal(cd.translateHint("N/A", "hair"), "N/A");
    assert.equal(cd.translateHint("Unknown", "hair"), "Desconhecido");
  });

  it("não trata seções da wiki como personagem", () => {
    assert.equal(cd.isSelectableCharacter("Characters"), false);
    assert.equal(cd.isSelectableCharacter("Minor Characters"), false);
    assert.equal(cd.isSelectableCharacter("Natsuki Subaru"), true);
  });

  it("traduz o Culto da Bruxa no singular", () => {
    assert.equal(affiliationsMap["Witch Cult"], "Culto da Bruxa");
    assert.equal(cd.translateAffiliation("Witch Cult"), "Culto da Bruxa");
  });
});
