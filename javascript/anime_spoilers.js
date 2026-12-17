/**
 * Status "sem spoiler" para o modo anime.
 *
 * O anime vai até o fim do Arco 6 (episódio 85, volume 25 da light novel).
 * Quem morre, é selado ou muda de estado só depois disso aparece aqui com o
 * status que o espectador do anime conhece. O valor fica em inglês, no mesmo
 * formato da wiki, e passa pela tradução normal (pt/en).
 *
 * Revisar quando sair temporada nova: tirar daqui quem o anime já alcançou.
 */
export const ANIME_LAST_EPISODE = 85;

export const ANIME_SAFE_STATUS = {
  // Morre no Arco 8.
  "Priscilla Barielle": "Alive",
  // O selamento em Ol Shamak é revelado bem depois do Arco 6.
  Al: "Alive",
  // No fim do Arco 5 ela só é capturada.
  "Sirius Romanée-Conti": "Alive",
  // O "Unknown" da wiki vem de acontecimentos posteriores; no anime ele está vivo.
  "Miklotov McMahon": "Alive",
  // Corpo original morto e "vive como Spica" só a partir do Arco 7.
  "Rui Arneb": "Alive",
  // O anime termina com ele selado; a morte vem depois.
  "Roy Alphard": "Alive (sealed)",
  // "Vive como Omega" é do Arco 7+; no anime ela é uma bruxa morta com a alma preservada.
  Echidna: "Deceased (body)<br>Alive (soul)",
  // A morte dele nunca aparece no anime.
  Hector: "Unknown",
};

/** Status a mostrar: o seguro no modo anime, o da wiki no modo completo. */
export function spoilerSafeStatus(name, wikiStatus, mode) {
  if (mode === "anime" && Object.hasOwn(ANIME_SAFE_STATUS, name)) return ANIME_SAFE_STATUS[name];
  return wikiStatus;
}
