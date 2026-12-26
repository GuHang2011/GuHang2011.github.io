"use strict";

(() => {
  const tools = document.querySelector("[data-shot-tools]");
  const search = document.querySelector("#shot-search");
  const grid = document.querySelector("#shot-results");
  const cards = [...document.querySelectorAll(".shot-card")];
  const buttons = [...document.querySelectorAll("[data-shot-category]")];
  const count = document.querySelector("[data-shot-count]");
  const empty = document.querySelector("[data-shot-empty]");
  const anchorNote = document.querySelector("[data-shot-anchor-note]");
  if (!tools || !search || !grid || !cards.length) return;

  const normalize = value => value.normalize("NFKC").toLowerCase().trim();
  // Index both languages before the reader replaces visible text.
  const text = new Map(cards.map(card => [card, normalize([
    card.id,
    card.dataset.shotKeywords || "",
    ...[...card.querySelectorAll("h2, .shot-context, figcaption > span[data-en]")].flatMap(node => [node.textContent, node.dataset.zh || "", node.dataset.en || ""]),
  ].join(" "))]));
  const categories = new Set(buttons.map(button => button.dataset.shotCategory));
  let category = "all";
  let editingSearch = false;
  let anchorRevealed = false;
  const chinese = () => document.documentElement.lang.startsWith("zh");

  function hashCard() {
    try {
      const id = decodeURIComponent(location.hash.slice(1));
      return cards.find(card => card.id === id);
    } catch { return undefined; }
  }

  function matches(card) {
    const terms = normalize(search.value).split(/\s+/u).filter(Boolean);
    return (category === "all" || card.dataset.shotGroup === category) && terms.every(term => text.get(card).includes(term));
  }

  function render() {
    cards.forEach(card => { card.hidden = !matches(card); });
    const visible = cards.filter(card => !card.hidden).length;
    buttons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.shotCategory === category)));
    count.textContent = chinese() ? `显示 ${visible} / ${cards.length} 个项目` : `Showing ${visible} of ${cards.length} projects`;
    empty.hidden = visible !== 0;
    anchorNote.hidden = !anchorRevealed;
    anchorNote.textContent = chinese()
      ? "已清除筛选，显示链接指定的项目。"
      : "Filters cleared to show the project specified by this link.";
    tools.querySelector("[data-shot-reset]").disabled = !search.value && category === "all";
  }

  function writeURL(method = "pushState") {
    const url = new URL(location.href);
    if (search.value.trim()) url.searchParams.set("q", search.value.trim()); else url.searchParams.delete("q");
    if (category !== "all") url.searchParams.set("category", category); else url.searchParams.delete("category");
    // An explicitly changed filter supersedes a previously opened project anchor.
    if (hashCard()?.hidden) url.hash = "";
    if (url.href === location.href) return false;
    try { history[method](history.state, "", url); return true; }
    catch { return false; }
  }

  function readURL() {
    editingSearch = false;
    const params = new URL(location.href).searchParams;
    search.value = params.get("q") || "";
    category = categories.has(params.get("category")) ? params.get("category") : "all";
    const target = hashCard();
    anchorRevealed = Boolean(target && !matches(target));
    if (anchorRevealed) {
      search.value = "";
      category = "all";
    }
    render();
    if (anchorRevealed) writeURL("replaceState");
    if (target) requestAnimationFrame(() => target.scrollIntoView({ block: "start", behavior: "instant" }));
    restorePreview(target, params.get("view"));
  }

  function change() {
    anchorRevealed = false;
    render();
  }

  function editSearch(event) {
    change();
    // Commit the first edit immediately, then refine the same history entry.
    if (!event.isComposing && writeURL(editingSearch ? "replaceState" : "pushState")) editingSearch = true;
  }
  search.addEventListener("input", editSearch);
  search.addEventListener("compositionend", editSearch);
  search.addEventListener("blur", () => { editingSearch = false; });
  tools.addEventListener("submit", event => {
    event.preventDefault();
    editingSearch = false;
    change();
    writeURL();
  });
  buttons.forEach(button => button.addEventListener("click", () => {
    editingSearch = false;
    category = button.dataset.shotCategory;
    change();
    writeURL();
  }));
  document.querySelectorAll("[data-shot-reset]").forEach(button => button.addEventListener("click", () => {
    editingSearch = false;
    search.value = "";
    category = "all";
    change();
    writeURL();
    search.focus({ preventScroll: true });
  }));
  // A single history entry owns all enlarged views of the same project.
  const dialog = document.querySelector(".lightbox");
  let restorePreview = () => {};
  if (dialog?.querySelector(".lightbox-image")) {
    const controls = document.createElement("div");
    controls.className = "shot-switch";
    const prev = document.createElement("button");
    const next = document.createElement("button");
    next.className = "shot-next";
    prev.type = next.type = "button";
    const position = document.createElement("span");
    position.setAttribute("role", "status");
    controls.append(prev, position, next);
    dialog.querySelector(".lightbox-image").before(controls);
    let views = [], current = null, opener = null, fromURL = false;
    const items = card => [...card.querySelectorAll(".shot-button[data-preview]")];
    function label() {
      controls.hidden = views.length < 2;
      prev.textContent = chinese() ? "上一张" : "Previous";
      next.textContent = chinese() ? "下一张" : "Next";
      position.textContent = (views.indexOf(current) + 1) + " / " + views.length;
      position.setAttribute("aria-label", position.textContent + " · " + current.querySelector("img").alt);
    }
    function clearView() {
      const url = new URL(location.href);
      url.searchParams.delete("view");
      const state = { ...history.state };
      delete state.shotOpener;
      try { history.replaceState(state, "", url); } catch { /* Optional history. */ }
    }
    grid.addEventListener("click", event => {
      const button = event.target.closest(".shot-button[data-preview]");
      if (!button || !dialog.open) return;
      const card = button.closest(".shot-card");
      const first = !current;
      views = items(card);
      current = button;
      if (first) opener = views[history.state?.shotOpener] || button;
      label();
      if (fromURL) return;
      const url = new URL(location.href);
      url.hash = card.id;
      url.searchParams.set("view", String(views.indexOf(current) + 1));
      try {
        if (first) history.pushState({ ...history.state, shotOpener: views.indexOf(opener) }, "", url);
        else history.replaceState(history.state, "", url);
      } catch { /* Preview remains usable if the URL cannot be updated. */ }
    });
    // Reuse the image loader, error handling and retry action from academic.js.
    function step(by) {
      if (views.length > 1) views[(views.indexOf(current) + by + views.length) % views.length].click();
    }
    prev.addEventListener("click", () => step(-1));
    next.addEventListener("click", () => step(1));
    dialog.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey || views.length < 2) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      step(event.key === "ArrowLeft" ? -1 : 1);
    });
    // A direct fragment link can move focus back to the page after showModal().
    function focusSharedPreview() {
      if (dialog.open && !dialog.contains(document.activeElement)) {
        dialog.querySelector(".lightbox-close")?.focus({ preventScroll: true });
      }
    }
    restorePreview = (card, value) => {
      const button = card && /^[1-9]\d*$/.test(value) && items(card)[Number(value) - 1];
      if (!button) {
        if (value !== null) clearView();
        if (dialog.open && current) dialog.close();
        return;
      }
      if (dialog.open && current === button) return;
      if (!current) {
        const extra = (items(card)[history.state?.shotOpener] || button).closest("details");
        if (extra) extra.open = true;
      }
      fromURL = true;
      try { button.click(); } finally { fromURL = false; }
      requestAnimationFrame(focusSharedPreview);
      if (document.readyState !== "complete") window.addEventListener("load", focusSharedPreview, { once: true });
    };
    dialog.addEventListener("close", () => {
      if (dialog.open || !current) return;
      const trigger = opener;
      current = opener = null;
      if (trigger.getClientRects().length) {
        trigger.focus({ preventScroll: true });
        // A shared mobile view can sit far below the project's primary image.
        const rect = trigger.getBoundingClientRect();
        const header = document.querySelector(".site-header")?.getBoundingClientRect().bottom || 0;
        if (rect.top < header || rect.bottom > innerHeight) {
          trigger.scrollIntoView({ block: "center", behavior: "instant" });
        }
      }
      if (!new URL(location.href).searchParams.has("view")) return;
      if (Number.isInteger(history.state?.shotOpener)) history.back();
      else clearView();
    });
    document.addEventListener("portfolio-language-change", () => { if (current) label(); });
  }
  window.addEventListener("popstate", readURL);
  window.addEventListener("hashchange", readURL);
  document.addEventListener("portfolio-language-change", render);
  tools.hidden = false;
  readURL();
})();
