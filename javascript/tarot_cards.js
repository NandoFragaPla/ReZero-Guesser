/** Os 22 arcanos maiores animados. Os arquivos ficam em img/tarot. */
export const TAROT_CARDS = [
  { id: "00-fool", pt: "O Louco", en: "The Fool" },
  { id: "01-magician", pt: "O Mago", en: "The Magician" },
  { id: "02-high-priestess", pt: "A Sacerdotisa", en: "The High Priestess" },
  { id: "03-empress", pt: "A Imperatriz", en: "The Empress" },
  { id: "04-emperor", pt: "O Imperador", en: "The Emperor" },
  { id: "05-hierophant", pt: "O Hierofante", en: "The Hierophant" },
  { id: "06-lovers", pt: "Os Enamorados", en: "The Lovers" },
  { id: "07-chariot", pt: "O Carro", en: "The Chariot" },
  { id: "08-strength", pt: "A Força", en: "Strength" },
  { id: "09-hermit", pt: "O Eremita", en: "The Hermit" },
  { id: "10-wheel-of-fortune", pt: "A Roda da Fortuna", en: "Wheel of Fortune" },
  { id: "11-justice", pt: "A Justiça", en: "Justice" },
  { id: "12-hanged-man", pt: "O Enforcado", en: "The Hanged Man" },
  { id: "13-death", pt: "A Morte", en: "Death" },
  { id: "14-temperance", pt: "A Temperança", en: "Temperance" },
  { id: "15-devil", pt: "O Diabo", en: "The Devil" },
  { id: "16-tower", pt: "A Torre", en: "The Tower" },
  { id: "17-star", pt: "A Estrela", en: "The Star" },
  { id: "18-moon", pt: "A Lua", en: "The Moon" },
  { id: "19-sun", pt: "O Sol", en: "The Sun" },
  { id: "20-judgement", pt: "O Julgamento", en: "Judgement" },
  { id: "21-world", pt: "O Mundo", en: "The World" },
];

export const TAROT_BACK = "back";

export const tarotVideo = (id) => `img/tarot/${id}.mp4`;
export const tarotPoster = (id) => `img/tarot/${id}.webp`;

export function tarotName(id, lang) {
  const card = TAROT_CARDS.find((c) => c.id === id);
  if (!card) return id;
  return lang === "en" ? card.en : card.pt;
}
