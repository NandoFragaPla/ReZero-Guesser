import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CharacterData } from "../javascript/character_data.js";
import { setLang } from "../javascript/i18n.js";

// Trechos reais da wiki que davam valor errado no jogo.
const alcor = `{{Parent Tab}}
{{Character
|Name = Alcor
|Race = Reproduced Person
|Gender = Male
|Status = Alive
|Affinity=Yin attribute}}
'''Alcor''' is an exclusive character from the video game. Unknown history, Fire Magic everywhere.
==Abilities==
'''Shamak''': Alcor can cast Shamak.`;

async function statsFor(wikitext, name = "Teste") {
  const cd = new CharacterData();
  cd.fieldsCache.set(name, cd.extractFields(wikitext));
  return cd.loadCharacterStats(name);
}

describe("dados da wiki", () => {
  it("lê só a ficha, mesmo quando ela fecha }} na linha do último campo", () => {
    const cd = new CharacterData();
    assert.equal(cd.readTemplateField(alcor, "Affinity"), "Yin attribute");
    assert.equal(cd.readTemplateField(alcor, "Magic"), "N/A");
  });

  it("traduz a raça e a afinidade do Alcor", async () => {
    setLang("pt");
    const s = await statsFor(alcor, "Alcor");
    assert.equal(s.Race, "Pessoa Reproduzida");
    assert.equal(s.Elemental, "Yin");
    setLang("en");
    assert.equal((await statsFor(alcor, "Alcor")).Race, "Reproduced Person");
    setLang("pt");
  });

  it("a afinidade vem do campo Affinity, não da lista de magias usadas", async () => {
    setLang("pt");
    const subaru = "{{Character\n|Name = Subaru\n|Magic = [[Water Magic]], [[Yin Magic]]\n|Affinity = Yin Attribute\n}}";
    assert.equal((await statsFor(subaru)).Elemental, "Yin");
    const reinhard = "{{Character\n|Name = R\n|Affinity = None<ref name=\"x\">nota</ref>\n}}";
    assert.equal((await statsFor(reinhard)).Elemental, "Nenhuma");
    const roswaal = "{{Character\n|Name = R\n|Affinity = All Six Attributes\n}}";
    assert.equal((await statsFor(roswaal)).Elemental, "Fogo, Água, Vento, Terra, Yin, Yang");
    const semAffinity = "{{Character\n|Name = E\n|Magic = [[Fire Magic]]\n}}";
    assert.equal((await statsFor(semAffinity)).Elemental, "Fogo");
  });

  it("nota de rodapé não vira raça nem número", async () => {
    setLang("pt");
    const lilac = '{{Character\n|Name = Lilac\n|Race = Elf<ref group=note>Contrary to popular belief, it is not stated, however, she is an elf.</ref>\n}}';
    assert.equal((await statsFor(lilac)).Race, "Elfo");
    const cd = new CharacterData();
    assert.equal(
      cd.extractHeight('Growing taller every year<ref name="rzp" /><ref name="rzp2" /><br>110 cm (3\'7") (light novel)'),
      "110",
    );
  });

  it("altura em cm, em metros e em intervalo", () => {
    const cd = new CharacterData();
    assert.equal(cd.extractHeight('154 cm (5\'1")'), "154");
    assert.equal(cd.extractHeight("Over 15 meters (49'+)"), "1500");
    assert.equal(cd.extractHeight("1.72 m"), "172");
    assert.equal(cd.extractHeight("Somewhere between 170-179 cm (normal)<br> 208 cm (transformed)"), "170");
    assert.equal(cd.extractHeight("N/A"), "0");
  });

  it("idade: real vence aparência, arco não conta, 'over' vira +", () => {
    const cd = new CharacterData();
    assert.equal(cd.extractAge("14 (Arc 1-4)<br>15 (Arc 5+)", "Mimi"), "15");
    assert.equal(cd.extractAge("Around 20 (appearance)<br>Unknown (120+) (actual)", "Regulus"), "120+");
    assert.equal(cd.extractAge("Around 20 (appearance)<br>Unknown (actual)", "Hector"), "0");
    assert.equal(cd.extractAge("Looks around 11 or 12<br>Unknown (400+) (actual)", "Beatrice"), "400+");
    assert.equal(cd.extractAge("Estimated around 40<ref group=Note>it is unknown how he appeared 380 years later</ref>", "Al"), "40");
    assert.equal(cd.extractAge("Over 40", "Alec"), "40+");
    assert.equal(cd.extractAge("Unknown (at least over 100)", "Fortuna"), "100+");
    assert.equal(cd.extractAge("Late Teens", "X"), "0");
  });

  it("status novo sem tradução no mapa ainda sai em português", () => {
    setLang("pt");
    const cd = new CharacterData();
    assert.equal(cd.translateStatus("Unknown (active)"), "Desconhecido (Ativo)");
    assert.match(cd.translateStatus("Deceased (something new)"), /^Morto \(/);
  });
});
