/** Tira acento e caixa para "emilia" achar "Emília". */
export function normalizeName(value) {
  return String(value)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * 0 = o nome começa com o texto, 1 = alguma palavra começa, 2 = contém,
 * -1 = não combina. Serve para ordenar a lista enquanto a pessoa digita.
 */
export function matchRank(name, query) {
  const n = normalizeName(name);
  const q = normalizeName(query);
  if (!q) return 0;
  if (n.startsWith(q)) return 0;
  if (n.split(/[\s.'-]+/).some((word) => word.startsWith(q))) return 1;
  return n.includes(q) ? 2 : -1;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

/**
 * Caixa de busca com lista de personagens. A lista é montada uma vez e só é
 * filtrada depois; a imagem de cada item só baixa quando aparece na tela.
 */
export function createPicker({ input, list, root, getNames, imageFor, onPick }) {
  let items = [];
  let active = -1;
  let enabled = false;

  function visibleItems() {
    return items.filter((item) => !item.el.hidden);
  }

  function open() {
    list.classList.add("open");
  }

  function close() {
    list.classList.remove("open");
    active = -1;
    items.forEach((item) => item.el.classList.remove("selected"));
  }

  function render() {
    list.innerHTML = "";
    const fragment = document.createDocumentFragment();
    items = getNames().map((name) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "character-item";
      el.innerHTML = `<img src="${imageFor(name)}" alt="" loading="lazy" decoding="async" width="40" height="40"><span class="char-name">${escapeHTML(name)}</span>`;
      el.addEventListener("click", () => pick(name));
      fragment.appendChild(el);
      return { name, el };
    });
    list.appendChild(fragment);
    filter();
  }

  function filter() {
    const query = input.value;
    let shown = 0;
    for (const item of items) {
      const rank = matchRank(item.name, query);
      item.el.hidden = rank < 0;
      item.el.style.order = String(rank);
      if (rank >= 0) shown++;
    }
    active = -1;
    items.forEach((item) => item.el.classList.remove("selected"));
    if (query.trim() && shown > 0) {
      open();
      list.scrollTop = 0;
    } else close();
  }

  function sortedVisible() {
    return visibleItems().sort((a, b) => Number(a.el.style.order) - Number(b.el.style.order));
  }

  function pick(name) {
    if (!enabled) return;
    input.value = "";
    close();
    onPick(name);
  }

  function remove(name) {
    const index = items.findIndex((item) => item.name === name);
    if (index < 0) return;
    items[index].el.remove();
    items.splice(index, 1);
  }

  input.addEventListener("input", filter);
  input.addEventListener("focus", () => {
    if (input.value.trim()) filter();
  });
  input.addEventListener("keydown", (event) => {
    const visible = sortedVisible();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!visible.length) return;
      event.preventDefault();
      open();
      // As setas seguem a ordem que a pessoa vê, não a ordem do DOM.
      items.forEach((item) => item.el.classList.remove("selected"));
      const step = event.key === "ArrowDown" ? 1 : -1;
      active = active < 0 ? (step > 0 ? 0 : visible.length - 1) : (active + step + visible.length) % visible.length;
      visible[active].el.classList.add("selected");
      visible[active].el.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      if (!visible.length || !input.value.trim()) return;
      event.preventDefault();
      pick(visible[Math.max(active, 0)].name);
    } else if (event.key === "Escape") {
      close();
    }
  });
  document.addEventListener("click", (event) => {
    if (!root.contains(event.target)) close();
  });

  return {
    render,
    remove,
    close,
    setEnabled(value) {
      enabled = value;
      input.disabled = !value;
      if (!value) close();
    },
  };
}
