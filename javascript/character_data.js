import { affiliationsMap } from "./character_afiliation_data.js";
import { gendersMap } from "./character_gender_data.js";
import { getLang, getMode, t } from "./i18n.js";
import { racesMap } from "./character_race_data.js";
import { statusMap } from "./character_status_data.js";
import { mapLimit, readJSON, writeJSON } from "./storage.js";
import { spoilerSafeStatus } from "./anime_spoilers.js";

export const FALLBACK_IMAGE = "https://static.wikia.nocookie.net/rezero/images/e/e6/Site-logo.png";

/** Campos da infobox que o jogo usa. Guardamos só isso, não a página inteira. */
const WIKI_FIELDS = [
  "Gender",
  "Race",
  "Height",
  "Status",
  "Age",
  "Affiliation",
  "Previous Affiliation",
  "Magic",
  "Divine Protection",
  "Authority",
  "Light Novel",
  "Anime",
  "Hair Color",
  "Affinity",
  "Occupation",
  "Equipment",
];

const LIST_KEY = "rezero-list-v2";
const ANIME_KEY = "rezero-anime-v2";
// v3: a v2 guardou campos lidos com o bug da ficha que fechava na mesma linha.
const FIELDS_KEY = "rezero-fields-v3";

const ELEMENTS = [
  { en: "Fire", pt: "Fogo" },
  { en: "Water", pt: "Água" },
  { en: "Wind", pt: "Vento" },
  { en: "Earth", pt: "Terra" },
  { en: "Yin", pt: "Yin" },
  { en: "Yang", pt: "Yang" },
];
const FIELDS_MAX_AGE = 3 * 86400000;

export class CharacterData {
  constructor() {
    this.wikiApi = "https://rezero.fandom.com/api.php";
    this.imageMap = {};
    this.cachedList = [];
    this.cachedShuffled = [];
    this.cachedShuffleKey = "";
    this.fieldsCache = new Map();
    this.statsCache = new Map();
    this.animeSet = null;
    this.saveTimer = null;
    this.hydrateFields();
  }

  /** Lê os campos guardados em visitas anteriores. */
  hydrateFields() {
    const saved = readJSON(FIELDS_KEY);
    if (!saved || Date.now() - saved.savedAt > FIELDS_MAX_AGE) return;
    for (const [name, fields] of Object.entries(saved.data || {})) {
      this.fieldsCache.set(name, fields);
    }
  }

  scheduleFieldsSave() {
    if (this.saveTimer || typeof setTimeout !== "function") return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      writeJSON(FIELDS_KEY, {
        savedAt: Date.now(),
        data: Object.fromEntries(this.fieldsCache),
      });
    }, 400);
  }

  /** Imagem da wiki redimensionada no servidor. A original chega a 1920px. */
  imageUrl(name, width = 400) {
    const base = this.imageMap[name];
    if (!base || base === FALLBACK_IMAGE) return FALLBACK_IMAGE;
    return `${base}/revision/latest/scale-to-width-down/${width}`;
  }

  hasRealImage(name) {
    const base = this.imageMap[name];
    return Boolean(base) && base !== FALLBACK_IMAGE;
  }

  async fetchJSON(params) {
    const res = await fetch(`${this.wikiApi}?${params}&format=json&origin=*`);
    if (!res.ok) throw new Error(`Wiki respondeu ${res.status}`);
    return res.json();
  }

  hashString(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  gcd(a, b) {
    let x = Math.abs(a);
    let y = Math.abs(b);
    while (y) {
      const t = y;
      y = x % y;
      x = t;
    }
    return x;
  }

  mod(n, m) {
    if (m <= 0) return 0;
    return ((n % m) + m) % m;
  }

  /** Índice do dia no calendário local, estável mesmo com horário de verão. */
  calendarDayIndex(date = new Date()) {
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const start = new Date(2020, 0, 1);
    return Math.round((day.getTime() - start.getTime()) / 86400000);
  }

  /**
   * Passo coprimo com o tamanho da lista. Dias seguidos não caem em vizinhos
   * e a rotação só repete um personagem depois de percorrer a lista inteira.
   */
  dailyStep(length) {
    if (length <= 2) return 1;
    const origin = this.hashString("rezero-guesser-step-v3") % (length - 1);
    for (let k = 0; k < length - 1; k++) {
      const step = ((origin + k) % (length - 1)) + 1;
      if (step === 1 || step === length - 1) continue;
      if (this.gcd(step, length) === 1) return step;
    }
    return 1;
  }

  // Formata string para Title Case (Ex: "WITNESS" -> "Witness")
  formatTitleCase(str) {
    if (!str) return "";
    return str
      .split(" ")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(" ");
  }

  // Busca a tradução no seu mapa. Se não existir, retorna o nome original formatado.
  translateAffiliation(name) {
    const formattedName = this.formatTitleCase(name);
    if (getLang() === "en") return formattedName;
    return affiliationsMap[formattedName] || formattedName;
  }

  translateRace(name) {
    const clean = this.cleanWikiText(name);
    if (!clean || /^(unknown|n\/a)$/i.test(clean)) return t("unknown");
    const formattedName = this.formatTitleCase(clean);
    if (getLang() === "en") return formattedName;
    return racesMap[formattedName] || formattedName;
  }

  translateGender(name) {
    const clean = this.cleanWikiText(name);
    if (!clean) return t("unknown");
    const formattedName = this.formatTitleCase(clean);
    if (getLang() === "en") return formattedName;
    return gendersMap[formattedName] || formattedName;
  }

  /**
   * Tira as notas de rodapé. A forma curta <ref name="x" /> sai primeiro:
   * senão ela "casaria" com o </ref> de outra nota e apagaria o texto do meio.
   */
  stripRefs(value) {
    return String(value || "")
      .replace(/<ref[^>]*\/>/gi, "")
      .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "");
  }

  /** Tira link, ref e template da wiki e deixa o texto que a pessoa lê. */
  cleanWikiText(value) {
    if (!value) return "";
    return this.stripRefs(value)
      .replace(/\{\{[\s\S]*?\}\}/g, "")
      .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, "$1")
      .replace(/'{2,}/g, "")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
  }

  normalizeWikiKey(value) {
    return this.cleanWikiText(value)
      .toLowerCase()
      .replace(/<br\s*\/?>/gi, "<br>")
      .replace(/\s+/g, " ")
      .trim();
  }

  translateStatus(name) {
    if (!name) return t("unknown");
    const clean = this.cleanWikiText(name).replace(/<br\s*\/?>/gi, "<br>");
    if (!clean || clean === "N/A") return t("unknown");
    if (getLang() === "en") return clean;
    if (statusMap[name.trim()]) return statusMap[name.trim()];
    const target = this.normalizeWikiKey(clean);
    for (const key in statusMap) {
      if (this.normalizeWikiKey(key) === target) return statusMap[key];
    }
    // Status novo na wiki que ainda não está no mapa: traduz pelo menos a palavra principal.
    return clean
      .replace(/\bDeceased\b/gi, "Morto")
      .replace(/\bAlive\b/gi, "Vivo")
      .replace(/\bUnknown\b/gi, "Desconhecido")
      .replace(/\bUndead\b/gi, "Morto-vivo");
  }

  /**
   * Maior idade citada, mantendo o "+". Ignora o número do arco, do volume e
   * das notas de rodapé ("14 (Arc 1-4)<br>15 (Arc 5+)" vira 15, não 5+).
   */
  extractAge(str, charName) {
    if (charName.includes("Roswaal K.")) return t("unknown");
    if (!str || str === "N/A") return "0";

    let segments = this.cleanWikiText(str).split(/<br\s*\/?>/i);
    // "Around 20 (appearance)<br>Unknown (actual)": vale a idade real, não a aparência.
    const actual = segments.filter((s) => /\(actual\)/i.test(s));
    if (actual.length) segments = actual;
    const cleanStr = segments
      .join(" ")
      .replace(/\([^()]*\b(?:arcs?|ex|volume|episode|chapter|page)\b[^()]*\)/gi, "")
      .replace(/\bEx\s*\d+/gi, "");
    const matches = cleanStr.match(/\d+/g);
    if (!matches) return "0";

    const maxAge = Math.max(...matches.map(Number));
    const atLeast = new RegExp(`(?:\\bover|\\bat least[^\\d]*)\\s*${maxAge}\\b|\\b${maxAge}\\+`, "i");
    return atLeast.test(cleanStr) ? `${maxAge}+` : `${maxAge}`;
  }

  /** Altura em centímetros. Aceita "154 cm", "1.72 m" e "Over 15 meters". */
  extractHeight(str) {
    if (!str || str === "N/A") return "0";
    const cleanStr = this.cleanWikiText(str).toLowerCase();
    // Num intervalo ("170-179 cm") vale o primeiro número.
    const unit = cleanStr.match(
      /(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(cm|centimet(?:er|re)s?|m|met(?:er|re)s?)\b/,
    );
    if (unit) {
      const value = parseFloat(unit[1].replace(",", "."));
      const cm = unit[2].startsWith("c") ? value : value * 100;
      return String(Math.round(cm));
    }
    const plain = cleanStr.match(/\d+/);
    return plain ? plain[0] : "0";
  }

  /**
   * Texto de dica pronto para exibir: uma entrada por linha (separadas por <br>)
   * e as observações entre parênteses, já traduzidas. Ex.: "Volume 7 (retrospectiva)".
   */
  translateHint(raw, kind) {
    if (!raw || raw === "N/A") return "N/A";
    const clean = this.cleanWikiText(raw).replace(/\{\{|\}\}/g, "");
    const entries = clean
      .split(/<br\s*\/?>/i)
      // "Título A (nota) Título B (nota)" na mesma linha são duas entradas.
      .flatMap((line) => line.split(/(?<=\))\s+(?=[^\s(])/))
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const notes = [...line.matchAll(/\(([^()]*)\)/g)].map((m) => this.translateHintNote(m[1].trim()));
        const main = line.replace(/\([^()]*\)/g, "").replace(/\s{2,}/g, " ").trim();
        const text = kind === "hair" ? this.translateHairColor(main) : this.translateDebut(main);
        return [text, ...notes.filter(Boolean).map((n) => `(${n})`)].filter(Boolean).join(" ");
      })
      .filter(Boolean);
    return entries.length ? entries.join("<br>") : "N/A";
  }

  translateDebut(str) {
    const english = getLang() === "en";
    return str
      .replace(/^Re:\s*Zero\s+(?=(?:Ex\s+)?Light Novel|Tanpenshuu)/i, "")
      .replace(/^(Ex\s+)?Light Novel\s+Volume/i, (_, ex) => (ex ? "Ex Volume" : "Volume"))
      .replace(/^(Ex|Tanpenshuu)\s+Volume\s+(\d+)/i, english ? "$1 Volume $2" : "$1, volume $2")
      .replace(/\bArc\s+(\d+)/gi, english ? "Arc $1" : "Arco $1")
      .replace(/\bPage\s+(\d+)/gi, english ? "Page $1" : "Página $1")
      .replace(/\bEpisode\s+(\d+)/gi, english ? "Episode $1" : "Episódio $1");
  }

  translateHairColor(str) {
    if (!str) return "";
    if (/^unknown$/i.test(str)) return t("unknown");
    const english = getLang() === "en";
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    if (english) return cap(str);

    // Combinações que não seguem a regra "cor + claro/escuro".
    const phrases = [
      ["dark grey with white streaks", "cinza-escuro com mechas brancas"],
      ["transparent golden blonde", "loiro dourado transparente"],
      ["greyish-white", "branco-acinzentado"],
      ["milky-white", "branco-leitoso"],
      ["orange-brown", "castanho-alaranjado"],
      ["yellow-green", "verde-amarelado"],
      ["blackish brown", "castanho-escuro"],
      ["chestnut brown", "castanho"],
      ["charred brown", "castanho queimado"],
      ["golden blonde", "loiro dourado"],
      ["golden brown", "castanho-dourado"],
      ["ashen brown", "castanho-acinzentado"],
      ["ashen grey", "cinza-claro"],
      ["ashen gray", "cinza-claro"],
      ["grey brown", "castanho-acinzentado"],
      ["tan brown", "castanho-claro"],
      ["cream blonde", "loiro creme"],
      ["flaming red", "vermelho vivo"],
      ["indigo blue", "azul-índigo"],
      ["navy blue", "azul-marinho"],
      ["sky blue", "azul-celeste"],
      ["rust red", "vermelho-ferrugem"],
    ];
    const colors = {
      black: "preto", white: "branco", grey: "cinza", gray: "cinza", silver: "prateado",
      blonde: "loiro", brown: "castanho", red: "vermelho", orange: "laranja", yellow: "amarelo",
      green: "verde", blue: "azul", purple: "roxo", pink: "rosa", gold: "dourado", indigo: "índigo",
      auburn: "ruivo", cyan: "ciano", magenta: "magenta", lime: "verde-limão", flax: "loiro-claro",
      platinum: "platinado", rust: "ferrugem", cream: "creme",
    };
    const shades = {
      light: "claro", pale: "claro", dark: "escuro", deep: "escuro", bright: "vivo", dull: "opaco",
      greyish: "acinzentado", grayish: "acinzentado", reddish: "avermelhado", purplish: "arroxeado",
    };

    let text = ` ${str.toLowerCase()} `;
    for (const [en, pt] of phrases) text = text.replace(new RegExp(`\\b${en}\\b`, "g"), pt);
    text = text
      .replace(/\b([a-z]+)\s+([a-z]+)\b/g, (whole, shade, base) =>
        shades[shade] && colors[base] ? `${colors[base]}-${shades[shade]}` : whole,
      )
      .replace(/\b[a-z]+\b/g, (word) => colors[word] || word)
      .replace(/\s*&\s*|\band\b/g, " e ")
      .replace(/\bwith\b/g, "com")
      .replace(/\s{2,}/g, " ")
      .trim();
    return cap(text);
  }

  /** Observação entre parênteses: "flashback", "anime/current", "cameo, flashback"... */
  translateHintNote(note) {
    if (!note || getLang() === "en") return note;
    const notes = {
      "non-canon side story": "história paralela não canônica",
      "canon side story": "história paralela canônica",
      "side story volume": "volume de histórias paralelas",
      "web novel ex chapter": "capítulo EX da web novel",
      "comic alive side story": "história paralela da Comic Alive",
      "light novel side story": "história paralela da light novel",
      "most commonly seen": "aparência mais comum",
      "with light sphere": "com a Esfera de Luz",
      "original body": "corpo original",
      "shop special": "brinde de loja",
      "main story": "história principal",
      "side story": "história paralela",
      "pre-injury": "antes do ferimento",
      "post-injury": "depois do ferimento",
      "light novel": "light novel",
      "web novel": "web novel",
      chronological: "cronológico",
      introduction: "apresentação",
      silhouette: "silhueta",
      flashback: "retrospectiva",
      referenced: "citado",
      mentioned: "mencionado",
      appearance: "aparição",
      variable: "variável",
      currently: "atual",
      current: "atual",
      formerly: "antigo",
      former: "antigo",
      original: "original",
      illusion: "ilusão",
      natural: "natural",
      actual: "aparição",
      asleep: "dormindo",
      cameo: "participação",
      debut: "estreia",
      image: "imagem",
      shown: "mostrado",
      dyed: "tingido",
      past: "passado",
      anime: "anime",
    };
    return note
      .split(/\s*([,/])\s*/)
      .map((piece) => {
        if (piece === "," || piece === "/") return piece === "," ? ", " : "/";
        const key = piece.toLowerCase();
        if (notes[key]) return notes[key];
        const as = piece.match(/^as\s+(.+)$/i);
        if (as) return `como ${as[1]}`;
        return piece;
      })
      .join("");
  }

  /**
   * Afinidade elemental. O campo "Affinity" da wiki é o dado certo; "Magic"
   * lista magias que o personagem já usou e só entra quando não há Affinity.
   */
  translateAffinity(affinityRaw, magicRaw, charName = "") {
    if (charName.includes("Julius") || charName.includes("Arakiya")) return t("allMagic");
    const affinity = this.cleanWikiText(affinityRaw);
    if (!affinity || affinity === "N/A") return this.translate(magicRaw, "magic", charName);
    if (/^none\b/i.test(affinity)) return t("noAffinity");
    const english = getLang() === "en";
    const pick = /\ball six\b/i.test(affinity)
      ? ELEMENTS
      : ELEMENTS.filter((el) => new RegExp(`\\b${el.en}\\b`, "i").test(affinity));
    if (!pick.length) return this.translate(magicRaw, "magic", charName);
    return pick.map((el) => (english ? el.en : el.pt)).join(", ");
  }

  translate(val, type = "default", charName = "") {
    if (
      type === "magic" &&
      (charName.includes("Julius") || charName.includes("Arakiya"))
    ) {
      return t("allMagic");
    }

    if (
      !val ||
      val === "N/A" ||
      val === "" ||
      val.toLowerCase().includes("unknown") ||
      val.toLowerCase() === "none"
    ) {
      return type === "binary" ? t("no") : t("unknown");
    }

    if (type === "magic") {
      const allowedMagics = [
        { en: "Fire Magic", pt: "Fogo" },
        { en: "Water Magic", pt: "Água" },
        { en: "Wind Magic", pt: "Vento" },
        { en: "Earth Magic", pt: "Terra" },
        { en: "Yin Magic", pt: "Yin" },
        { en: "Yang Magic", pt: "Yang" },
      ];
      const english = getLang() === "en";
      let found = allowedMagics
        .filter((m) => val.toLowerCase().includes(m.en.toLowerCase()))
        .map((m) => (english ? m.en.replace(" Magic", "") : m.pt));
      return found.length > 0 ? found.join(", ") : t("unknown");
    }

    if (getLang() === "en") return val;

    const words = {
      Male: "Masculino",
      Female: "Feminino",
      Human: "Humano",
      Spirit: "Espírito",
      Oni: "Oni",
    };
    return val
      .split(",")
      .map((item) => words[item.trim()] || item.trim())
      .join(", ");
  }

  async loadCharacters() {
    if (this.cachedList.length > 0) return this.cachedList;
    if (!this.loadingList) {
      this.loadingList = this.fetchCharacterList().finally(() => {
        this.loadingList = null;
      });
    }
    return this.loadingList;
  }

  /**
   * A lista vale até a meia-noite: todo mundo que abre no mesmo dia joga com a
   * mesma lista, e o personagem do dia continua igual para todos.
   */
  async fetchCharacterList() {
    const today = this.calendarDayIndex();
    const saved = readJSON(LIST_KEY);
    if (saved && saved.day === today && Array.isArray(saved.titles) && saved.titles.length) {
      this.imageMap = saved.images || {};
      this.cachedList = saved.titles;
      return saved.titles;
    }

    let allTitles = [],
      cmcontinue = "";
    do {
      const data = await this.fetchJSON(
        `action=query&list=categorymembers&cmtitle=Category:Characters&cmtype=page&cmlimit=500${cmcontinue ? `&cmcontinue=${encodeURIComponent(cmcontinue)}` : ""}`,
      );
      if (data.query)
        allTitles = allTitles.concat(
          data.query.categorymembers.map((c) => c.title),
        );
      cmcontinue = data.continue ? data.continue.cmcontinue : null;
    } while (cmcontinue);
    allTitles = allTitles.filter((title) => this.isSelectableCharacter(title));
    await this.fetchImages(allTitles);
    this.cachedList = allTitles;
    writeJSON(LIST_KEY, { day: today, titles: allTitles, images: this.imageMap });
    return allTitles;
  }

  /** Extrai da página só os campos usados pelo jogo. */
  extractFields(wikitext) {
    const fields = {};
    for (const field of WIKI_FIELDS) {
      const value = this.readTemplateField(wikitext, field);
      if (value !== "N/A") fields[field] = value;
    }
    return fields;
  }

  rememberFields(name, wikitext) {
    const fields = this.extractFields(wikitext);
    this.fieldsCache.set(name, fields);
    this.scheduleFieldsSave();
    return fields;
  }

  async getWikiFields(name) {
    if (this.fieldsCache.has(name)) return this.fieldsCache.get(name);
    const data = await this.fetchJSON(
      `action=parse&page=${encodeURIComponent(name)}&prop=wikitext`,
    );
    if (!data.parse) return null;
    return this.rememberFields(name, data.parse.wikitext["*"]);
  }

  /**
   * Recorta só a ficha do personagem ({{Character ... }}), contando as chaves.
   * Sem isso, quando a ficha fecha com }} na mesma linha do último campo,
   * o valor desse campo engolia a página inteira.
   */
  extractInfobox(wikitext) {
    if (this.lastInfobox?.text === wikitext) return this.lastInfobox.box;
    let box = wikitext;
    let depth = 0;
    let start = -1;
    for (let i = 0; i < wikitext.length - 1; i++) {
      const pair = wikitext[i] + wikitext[i + 1];
      if (pair === "{{") {
        if (depth === 0) start = i + 2;
        depth++;
        i++;
      } else if (pair === "}}" && depth > 0) {
        depth--;
        i++;
        if (depth === 0) {
          const block = wikitext.slice(start, i - 1);
          if (/\n\s*\|\s*(?:Name|Race|Gender)\s*=/i.test(block)) {
            box = block;
            break;
          }
        }
      }
    }
    this.lastInfobox = { text: wikitext, box };
    return box;
  }

  /** Lê um campo de infobox sem cortar no | de um link nem engolir o campo seguinte. */
  readTemplateField(wikitext, field) {
    wikitext = this.extractInfobox(wikitext);
    const escaped = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = wikitext.match(
      new RegExp(
        `(?:^|\\n)\\|\\s*${escaped}\\s*=[ \\t]*([\\s\\S]*?)(?=\\n\\s*\\||\\n\\s*\\}\\}|$)`,
        "i",
      ),
    );
    const value = match ? match[1].trim() : "";
    return value || "N/A";
  }

  /** Um item de afiliação, na ordem da wiki, sem markup. */
  affiliationName(chunk) {
    const link = chunk.match(/\[\[([^\[\]]+)\]\]/);
    let name = link
      ? link[1].includes("|")
        ? link[1].split("|").pop()
        : link[1].includes("#")
          ? link[1].split("#").pop()
          : link[1]
      : this.cleanWikiText(chunk);
    name = name.replace(/<[^>]+>/g, "").replace(/^\|+/, "").trim();
    if (!name || /=/.test(name)) return "";
    if (/^(expand|n\/a|unknown|none)$/i.test(name)) return "";
    return name;
  }

  parseAffiliationList(str) {
    if (!str || str === "N/A") return [];
    const canon = str.split(/\{\{Expand/i)[0].split(/Show non-canon/i)[0];
    const names = [];
    const seen = new Set();
    for (const line of canon.split(/\n|<br\s*\/?>/i)) {
      let current = "";
      let square = 0;
      let curly = 0;
      const chunks = [];
      for (const ch of line) {
        if (ch === "[") square++;
        else if (ch === "]" && square) square--;
        else if (ch === "{") curly++;
        else if (ch === "}" && curly) curly--;
        if (ch === "," && square === 0 && curly === 0) {
          chunks.push(current);
          current = "";
          continue;
        }
        current += ch;
      }
      chunks.push(current);
      for (const chunk of chunks) {
        const name = this.affiliationName(chunk);
        if (!name) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        names.push(name);
      }
    }
    return names;
  }

  /** Páginas-índice da wiki, não personagens. */
  isSelectableCharacter(title) {
    return title !== "Characters" && title !== "Minor Characters";
  }

  extractAnimeField(wikitext) {
    const value = this.readTemplateField(wikitext, "Anime");
    return value === "N/A" ? "" : value;
  }

  /** Estreia de verdade no anime. Só "mentioned" não conta como aparição. */
  appearedInAnime(raw) {
    if (!raw) return false;
    const clean = raw
      .replace(/<ref[\s\S]*?<\/ref>/gi, "")
      .replace(/\{\{[\s\S]*?\}\}/g, "")
      .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1")
      .replace(/<br\s*\/?>/gi, "\n")
      .trim();
    if (!clean || /^(n\/a|unknown|none|-+)$/i.test(clean)) return false;
    const parts = clean
      .split("\n")
      .map((part) => part.trim())
      .filter((part) => /episode/i.test(part));
    return parts.some((part) => !/\(mentioned\)/i.test(part));
  }

  async loadAnimeNames() {
    if (this.animeSet) return this.animeSet;
    const today = this.calendarDayIndex();
    const saved = readJSON(ANIME_KEY);
    if (saved && saved.day === today && Array.isArray(saved.names)) {
      this.animeSet = new Set(saved.names);
      return this.animeSet;
    }
    const all = await this.loadCharacters();
    const names = new Set();
    const chunks = [];
    for (let i = 0; i < all.length; i += 25) chunks.push(all.slice(i, i + 25));
    // Antes eram 14 pedidos em fila. Agora vão 5 por vez.
    await mapLimit(chunks, 5, async (chunk) => {
      const data = await this.fetchJSON(
        `action=query&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(chunk.join("|"))}`,
      );
      const pages = data.query?.pages || {};
      for (const id in pages) {
        const page = pages[id];
        const text = page.revisions?.[0]?.slots?.main?.["*"] || "";
        if (text && page.title) this.rememberFields(page.title, text);
        if (page.title && this.appearedInAnime(this.extractAnimeField(text))) {
          names.add(page.title);
        }
      }
    });
    this.animeSet = names;
    writeJSON(ANIME_KEY, { day: today, names: [...names] });
    return names;
  }

  async getPlayableCharacters() {
    const all = await this.loadCharacters();
    if (getMode() !== "anime") return all;
    const anime = await this.loadAnimeNames();
    return all.filter((name) => anime.has(name));
  }

  async fetchImages(titles) {
    const chunks = [];
    for (let i = 0; i < titles.length; i += 50) chunks.push(titles.slice(i, i + 50));
    // Os pedidos de imagem não dependem um do outro: vão todos juntos.
    await Promise.all(
      chunks.map(async (chunk) => {
        const data = await this.fetchJSON(
          `action=query&titles=${encodeURIComponent(chunk.join("|"))}&prop=pageimages&pithumbsize=250`,
        );
        const pages = data.query?.pages || {};
        for (const id in pages) {
          const p = pages[id];
          this.imageMap[p.title] = p.thumbnail
            ? p.thumbnail.source.split("/revision/latest")[0]
            : FALLBACK_IMAGE;
        }
      }),
    );
  }

  async loadCharacterStats(name) {
    // O modo entra na chave: o mesmo personagem tem status diferente no modo anime.
    const cacheKey = `${getLang()}:${getMode()}:${name}`;
    if (this.statsCache.has(cacheKey)) return this.statsCache.get(cacheKey);

    const fields = await this.getWikiFields(name);
    if (!fields) return null;

    const getField = (f) => fields[f] || "N/A";

    const currentAff = this.parseAffiliationList(getField("Affiliation"));
    const prevAff = this.parseAffiliationList(getField("Previous Affiliation"));
    const finalAff = currentAff.length > 0 ? currentAff : prevAff;

    // Limpa o status de referências da Wiki antes de traduzir
    // No modo anime, mortes e selamentos que o anime ainda não mostrou ficam escondidos.
    const rawStatus = spoilerSafeStatus(name, this.stripRefs(getField("Status")).trim(), getMode());

    const stats = {
      Character: name,
      // 1. Usa o novo dicionário de Gênero
      Gender: this.translateGender(getField("Gender")),

      // 2. Usa o novo dicionário de Raça e trata múltiplos valores (ex: "Elf, Spirit")
      // Limpa antes de separar por vírgula: uma nota de rodapé com vírgula virava várias "raças".
      Race:
        getField("Race") !== "N/A"
          ? this.cleanWikiText(getField("Race"))
              .split(",")
              .map((r) => this.translateRace(r))
              .join(", ")
          : t("unknown"),

      Height: this.extractHeight(getField("Height")),

      // 3. Usa o novo dicionário de Status
      Status: this.translateStatus(rawStatus),

      Age: this.extractAge(getField("Age"), name),

      // 4. Afiliação já estava correta chamando o seu mapa
      Afiliation:
        finalAff.length > 0
          ? finalAff.map((s) => this.translateAffiliation(s)).join(", ")
          : t("unknown"),

      AfiliationArray: finalAff.map((s) => s.toLowerCase()),
      Elemental: this.translateAffinity(getField("Affinity"), getField("Magic"), name),
      Protection: getField("Divine Protection").length > 5 ? t("yes") : t("no"),
      Authority: getField("Authority").length > 5 ? t("yes") : t("no"),
      Image: this.imageUrl(name, 400),
      DebutLN: this.translateHint(getField("Light Novel"), "debut"),
      DebutAnime: this.translateHint(getField("Anime"), "debut"),
      HairColor: this.translateHint(getField("Hair Color"), "hair"),
      Occupation: this.cleanWikiText(getField("Occupation")).replace(/<br\s*\/?>/gi, ", ") || "N/A",
      Equipment: this.cleanWikiText(getField("Equipment")).replace(/<br\s*\/?>/gi, ", ") || "N/A",
    };
    this.statsCache.set(cacheKey, stats);
    return stats;
  }

  async characterGuess(ansName, gName) {
    const a = await this.loadCharacterStats(ansName);
    const g = await this.loadCharacterStats(gName);
    if (!a || !g) return {};
    const isWinningGuess = ansName === gName;
    const res = {};
    const simpleFields = [
      "Gender",
      "Race",
      "Elemental",
      "Protection",
      "Authority",
      "Status",
    ];

    simpleFields.forEach((k) => {
      if (isWinningGuess) res[k] = "correct";
      else {
        const valA = a[k].toLowerCase();
        const valG = g[k].toLowerCase();
        res[k] =
          valA === valG
            ? "correct"
            : valA.includes(valG) || valG.includes(valA)
              ? "partial"
              : "incorrect";
      }
    });

    if (isWinningGuess) res.Afiliation = "correct";
    else {
      const hasCommon = a.AfiliationArray.some((aff) =>
        g.AfiliationArray.includes(aff),
      );
      const exactMatch =
        a.AfiliationArray.length === g.AfiliationArray.length &&
        a.AfiliationArray.every((aff) => g.AfiliationArray.includes(aff));
      if (exactMatch) res.Afiliation = "correct";
      else if (hasCommon) res.Afiliation = "partial";
      else res.Afiliation = "incorrect";
    }

    const compare = (vA, vG) => {
      if (isWinningGuess) return "correct";
      const nA = parseInt(vA.replace("+", ""));
      const nG = parseInt(vG.replace("+", ""));
      if (nA === nG) return "correct";
      if (isNaN(nA) || isNaN(nG) || nA === 0 || nG === 0) return "incorrect";
      return nA > nG ? "up" : "down";
    };

    res.AgeArrow = compare(a.Age, g.Age);
    res.HeightArrow = compare(a.Height, g.Height);
    res.Guess = isWinningGuess ? "correct" : "incorrect";
    return res;
  }

  /** Fisher-Yates com semente fixa: a mesma lista produz a mesma ordem para todos. */
  getShuffledList(list) {
    const normalized = list.slice().sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const key = `${normalized.length}:${this.hashString(normalized.join("\u0000"))}`;
    if (key === this.cachedShuffleKey && this.cachedShuffled.length > 0) {
      return this.cachedShuffled;
    }
    const arr = normalized.slice();
    let s = (0x9e3779b9 ^ this.hashString("rezero-guesser-shuffle-v3")) | 0;
    const next = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    this.cachedShuffleKey = key;
    this.cachedShuffled = arr;
    return arr;
  }

  /**
   * Personagem do dia. Todos recebem o mesmo nome na mesma data, mas dias
   * consecutivos não seguem a ordem da wiki nem a ordem embaralhada.
   */
  pickCharacter(list, date = new Date()) {
    if (!list || list.length === 0) return null;
    const shuffled = this.getShuffledList(list);
    const length = shuffled.length;
    const step = this.dailyStep(length);
    const start = this.hashString("rezero-guesser-start-v3") % length;
    const index = this.mod(start + this.calendarDayIndex(date) * step, length);
    return shuffled[index];
  }

  async getCharacterForDay(offset = 0, now = new Date()) {
    const list = await this.getPlayableCharacters();
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    return this.pickCharacter(list, date);
  }

  async getDailyCharacter() {
    return this.getCharacterForDay(0);
  }

  async getYesterdayCharacter() {
    return this.getCharacterForDay(-1);
  }
}
