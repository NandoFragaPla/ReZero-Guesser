const STORAGE_KEY = "rezero-lang";

const messages = {
  pt: {
    guessTitle: "Adivinhe o personagem de Re:Zero de hoje!",
    dailyLabel: "Desafio diário",
    yesterday: "Personagem de ontem",
    count: "{n} personagens carregados",
    revealHint: "Revelar dica",
    hintIn: "Dica em {n} chutes",
    hintInOne: "Dica no próximo chute",
    hintDebut: "Estreia",
    loading: "Carregando Wiki...",
    typeName: "Digite o nome aqui...",
    loadError: "Erro ao carregar. Tente atualizar.",
    colCharacter: "Personagem",
    colGender: "Gênero",
    colRace: "Raça",
    colHeight: "Altura",
    colStatus: "Status",
    colAge: "Idade",
    colAffiliation: "Afiliação",
    colAffinity: "Afinidade",
    colProtection: "Proteção",
    colAuthority: "Autoridade",
    youGuessed: "Você adivinhou",
    youLost: "Você perdeu!",
    tries: "Você levou {n} tentativas",
    nextCharacter: "Próximo personagem em",
    close: "Fechar",
    unknown: "Desconhecido",
    yes: "Sim",
    no: "Não",
    hintHair: "Cabelo",
    hintAffiliation: "Afiliação",
    hintJob: "Ocupação",
    hintGear: "Equipamento",
    hintExtra: "Extra",
    allMagic: "Todos os elementos (via espíritos)",
    noAffinity: "Nenhuma",
    animeMode: "Anime Only Mode",
    completeMode: "Complete Mode",
    tabClassic: "Clássico",
    tabReveal: "Revelação",
    tabMemory: "Memória",
    gameModes: "Modos de jogo",
    revealTitle: "Quem está na imagem?",
    revealSub: "A cada erro a imagem fica mais nítida. Você tem {n} chances.",
    attemptsLeft: "Chances",
    streak: "Sequência",
    bestStreak: "Recorde",
    giveUp: "Desistir",
    next: "Próximo",
    revealWin: "Acertou! Era {name}",
    revealLose: "Era {name}",
    notIt: "Não é {name}",
    memoryTitle: "Jogo da Memória",
    memorySub: "Vire as cartas de tarô e encontre os pares.",
    easy: "Fácil",
    medium: "Médio",
    hard: "Difícil",
    moves: "Jogadas",
    time: "Tempo",
    pairs: "Pares",
    best: "Recorde",
    newGame: "Novo jogo",
    preparing: "Embaralhando cartas...",
    memoryWin: "Você encontrou todos os pares!",
    memoryResult: "{moves} jogadas em {time}",
    newRecord: "Novo recorde!",
    playAgain: "Jogar de novo",
    notEnough: "Poucos personagens com imagem neste modo.",
  },
  en: {
    guessTitle: "Guess today's Re:Zero character!",
    dailyLabel: "Daily challenge",
    yesterday: "Yesterday's character",
    count: "{n} characters loaded",
    revealHint: "Reveal hint",
    hintIn: "Hint in {n} guesses",
    hintInOne: "Hint after next guess",
    hintDebut: "Debut",
    loading: "Loading wiki...",
    typeName: "Type the name here...",
    loadError: "Failed to load. Try refreshing.",
    colCharacter: "Character",
    colGender: "Gender",
    colRace: "Race",
    colHeight: "Height",
    colStatus: "Status",
    colAge: "Age",
    colAffiliation: "Affiliation",
    colAffinity: "Affinity",
    colProtection: "Protection",
    colAuthority: "Authority",
    youGuessed: "You guessed it",
    youLost: "You lost!",
    tries: "It took you {n} tries",
    nextCharacter: "Next character in",
    close: "Close",
    unknown: "Unknown",
    yes: "Yes",
    no: "No",
    hintHair: "Hair",
    hintAffiliation: "Affiliation",
    hintJob: "Occupation",
    hintGear: "Equipment",
    hintExtra: "Extra",
    allMagic: "All elements (via spirits)",
    noAffinity: "None",
    animeMode: "Anime Only Mode",
    completeMode: "Complete Mode",
    tabClassic: "Classic",
    tabReveal: "Reveal",
    tabMemory: "Memory",
    gameModes: "Game modes",
    revealTitle: "Who is in the picture?",
    revealSub: "Every miss makes the picture sharper. You have {n} chances.",
    attemptsLeft: "Chances",
    streak: "Streak",
    bestStreak: "Best",
    giveUp: "Give up",
    next: "Next",
    revealWin: "Correct! It was {name}",
    revealLose: "It was {name}",
    notIt: "Not {name}",
    memoryTitle: "Memory Game",
    memorySub: "Flip the tarot cards and find the matching pairs.",
    easy: "Easy",
    medium: "Medium",
    hard: "Hard",
    moves: "Moves",
    time: "Time",
    pairs: "Pairs",
    best: "Best",
    newGame: "New game",
    preparing: "Shuffling cards...",
    memoryWin: "You found every pair!",
    memoryResult: "{moves} moves in {time}",
    newRecord: "New record!",
    playAgain: "Play again",
    notEnough: "Not enough characters with pictures in this mode.",
  },
};

const MODE_KEY = "rezero-mode";
let mode = "complete";

try {
  const savedMode = localStorage.getItem(MODE_KEY);
  if (savedMode === "anime" || savedMode === "complete") mode = savedMode;
} catch {
  mode = "complete";
}

export function getMode() {
  return mode;
}

export function setMode(next) {
  mode = next === "anime" ? "anime" : "complete";
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* ignora navegadores sem storage */
  }
  return mode;
}

let lang = "pt";

try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === "en" || saved === "pt") lang = saved;
} catch {
  lang = "pt";
}

export function getLang() {
  return lang;
}

export function setLang(next) {
  lang = next === "en" ? "en" : "pt";
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* ignora navegadores sem storage */
  }
  return lang;
}

export function t(key) {
  return messages[lang][key] ?? messages.pt[key] ?? key;
}

export function format(key, vars = {}) {
  return Object.entries(vars).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, value),
    t(key),
  );
}
