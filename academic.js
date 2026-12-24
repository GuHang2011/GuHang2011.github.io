"use strict";

(() => {
  const storageKey = "hang-gu-language";
  const browserLanguage = (navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en";
  let language = browserLanguage;
  const progress = document.querySelector(".reading-progress span");
  const menu = document.querySelector(".menu-toggle");
  const header = document.querySelector(".site-header");
  const filterState = { publications: "all", projects: "all" };
  const projectSearch = document.querySelector("#project-search");
  const clearSearch = document.querySelector("[data-clear-search]");
  const printProjects = document.querySelector("[data-print-projects]");
  const projectExpansion = document.querySelector("[data-project-expansion]");
  const expandProjects = document.querySelector("[data-project-expand]");
  let projectsExpanded = false;
  let editingProjects = false;
  let languageInitialized = false;
  let languageMotionTimer;
  // Keep both languages searchable when the visible language changes.
  const projectText = new Map([...document.querySelectorAll('[data-collection="projects"] [data-category]')].map(item => {
    const translations = [...item.querySelectorAll("[data-en][data-zh]")].flatMap(element => [element.dataset.en, element.dataset.zh]);
    return [item, [item.textContent, ...translations].join(" ").normalize("NFKC").toLowerCase()];
  }));

  function readProjectView() {
    if (!projectSearch) return;
    editingProjects = false;
    const params = new URL(location.href).searchParams;
    const requested = params.get("project");
    const choices = [...document.querySelectorAll('[data-filter-group="projects"] [data-filter]')];
    filterState.projects = choices.some(button => button.dataset.filter === requested) ? requested : "all";
    projectSearch.value = params.get("project-q") || "";
    projectsExpanded = params.get("projects") === "all";
    choices.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.filter === filterState.projects)));
  }

  function writeProjectView(mode = "replaceState") {
    if (!projectSearch) return;
    const url = new URL(location.href);
    for (const [key, value] of [
      ["project", filterState.projects === "all" ? "" : filterState.projects],
      ["project-q", projectSearch.value.trim()],
      ["projects", projectsExpanded ? "all" : ""],
    ]) {
      if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
    }
    // A new filter takes precedence over a project anchor it now hides.
    try {
      const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (target?.closest('[data-collection="projects"] [data-category]')?.hidden) url.hash = "";
    } catch { /* Leave malformed fragments alone. */ }
    if (url.href === location.href) return;
    try { history[mode](history.state, "", url); return true; } catch { return false; }
  }
  readProjectView();
  const projectFilterHelp = document.getElementById("project-filter-help");
  if (projectFilterHelp) projectFilterHelp.hidden = false;

  function updateCounts() {
    const query = (projectSearch?.value || "").normalize("NFKC").trim().toLowerCase();
    const terms = query.split(/\s+/u).filter(Boolean);
    for (const [group, filter] of Object.entries(filterState)) {
      const items = [...document.querySelectorAll(`[data-collection="${group}"] [data-category]`)];
      const curated = group === "projects" && expandProjects && !projectsExpanded && filter === "all" && !terms.length;
      items.forEach(item => {
        const matchesQuery = group !== "projects" || terms.every(term => projectText.get(item).includes(term));
        item.hidden = (filter !== "all" && item.dataset.category !== filter) || !matchesQuery || Boolean(curated && item.dataset.featured !== "true");
        item.classList.remove("first-visible", "last-visible");
      });
      const visible = items.filter(item => !item.hidden);
      visible[0]?.classList.add("first-visible");
      visible.at(-1)?.classList.add("last-visible");
      const label = document.querySelector(`[data-count="${group}"]`);
      if (label) label.textContent = language === "zh" ? `${visible.length} / ${items.length} 项` : `${visible.length} / ${items.length} items`;
      if (group === "projects") {
        const empty = document.querySelector("[data-project-empty]");
        if (empty) empty.hidden = visible.length > 0;
        if (printProjects) {
          printProjects.hidden = !visible.length;
          printProjects.textContent = language === "zh" ? `打印所列 ${visible.length} 项` : `Print ${visible.length} ${visible.length === 1 ? "project" : "projects"}`;
        }
        if (projectExpansion) projectExpansion.hidden = filter !== "all" || terms.length > 0;
        if (expandProjects) {
          expandProjects.setAttribute("aria-expanded", String(projectsExpanded));
          expandProjects.textContent = projectsExpanded
            ? (language === "zh" ? "收起，查看代表项目" : "Show selected projects")
            : (language === "zh" ? `展开全部 ${items.length} 个项目` : `Show all ${items.length} projects`);
        }
      }
    }
    if (clearSearch) clearSearch.disabled = !projectSearch.value;
  }

  function setLanguage(next, remember = false) {
    if (languageInitialized && next !== language && document.body && document.documentElement.dataset.readerMotion !== "reduce" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      clearTimeout(languageMotionTimer);
      document.body.classList.remove("language-changing");
      void document.body.offsetWidth;
      document.body.classList.add("language-changing");
      languageMotionTimer = setTimeout(() => document.body.classList.remove("language-changing"), 360);
    }
    language = next;
    document.documentElement.lang = next === "zh" ? "zh-CN" : "en";
    document.querySelectorAll("[data-en][data-zh]").forEach(el => { el.textContent = el.dataset[next]; });
    document.querySelectorAll("[data-en-label][data-zh-label]").forEach(el => {
      el.setAttribute("aria-label", el.dataset[`${next}Label`]);
    });
    document.querySelectorAll("[data-en-placeholder][data-zh-placeholder]").forEach(el => {
      el.placeholder = el.dataset[`${next}Placeholder`];
    });
    document.querySelectorAll("[data-en-alt][data-zh-alt]").forEach(el => {
      el.alt = el.dataset[`${next}Alt`];
    });
    document.querySelectorAll("[data-language]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.language === next));
    });
    for (const [selector, en, zh] of [
      [".menu-toggle", "Menu", "菜单"],
      [".back-top", "Back to top", "返回顶部"],
      [".lightbox-close", "Close preview", "关闭预览"],
      [".lightbox", "Project screenshot", "项目截图"],
      [".search-clear", "Clear search", "清除搜索"],
    ]) {
      const element = document.querySelector(selector);
      if (!element) continue;
      element.setAttribute("aria-label", next === "zh" ? zh : en);
      if (element.hasAttribute("title")) element.title = next === "zh" ? zh : en;
    }
    document.title = document.documentElement.dataset[next === "zh" ? "titleZh" : "titleEn"] || (next === "zh" ? "顾航 | 学术研究与工程实践" : "Hang Gu | Research & Engineering");
    updateCounts();
    document.dispatchEvent(new CustomEvent("portfolio-language-change", { detail: { language: next } }));
    if (remember) {
      try { localStorage.setItem(storageKey, next); } catch { /* Storage is optional. */ }
    }
    languageInitialized = true;
  }

  document.querySelectorAll("[data-language]").forEach(button => {
    button.addEventListener("click", () => setLanguage(button.dataset.language, true));
  });
  function restoreLanguage() {
    let next = browserLanguage;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === "zh" || saved === "en") next = saved;
    } catch { if (languageInitialized) return; }
    if (!languageInitialized || next !== language) setLanguage(next);
  }
  restoreLanguage();
  addEventListener("storage", event => {
    if (!event.key || event.key === storageKey) restoreLanguage();
  });
  addEventListener("pageshow", event => { if (event.persisted) restoreLanguage(); });

  document.querySelectorAll("[data-filter-group]").forEach(group => {
    const name = group.dataset.filterGroup;
    group.querySelectorAll("button").forEach(button => {
      button.addEventListener("click", () => {
        if (filterState[name] !== button.dataset.filter) {
          const collection = document.querySelector(`[data-collection="${name}"]`);
          if (collection && document.documentElement.dataset.readerMotion !== "reduce" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            clearTimeout(collection.filterMotionTimer);
            collection.classList.remove("filter-changing");
            void collection.offsetWidth;
            collection.classList.add("filter-changing");
            collection.filterMotionTimer = setTimeout(() => collection.classList.remove("filter-changing"), 520);
          }
        }
        filterState[name] = button.dataset.filter;
        group.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === button)));
        updateCounts();
        if (name === "projects") writeProjectView("pushState");
      });
    });
  });
  function editProjects(event) {
    updateCounts();
    if (event.isComposing) return;
    if (writeProjectView(editingProjects ? "replaceState" : "pushState")) editingProjects = true;
  }
  projectSearch?.addEventListener("input", editProjects);
  projectSearch?.addEventListener("compositionend", editProjects);
  projectSearch?.addEventListener("blur", () => { editingProjects = false; });
  clearSearch?.addEventListener("click", () => {
    projectSearch.value = "";
    updateCounts();
    writeProjectView("pushState");
    projectSearch.focus();
  });
  function resetProjects(mode = "replaceState") {
    projectsExpanded = true;
    filterState.projects = "all";
    if (projectSearch) projectSearch.value = "";
    document.querySelectorAll('[data-filter-group="projects"] button').forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.filter === "all"));
    });
    updateCounts();
    writeProjectView(mode);
  }
  document.querySelector("[data-reset-projects]")?.addEventListener("click", () => {
    resetProjects("pushState");
    projectSearch?.focus();
  });
  expandProjects?.addEventListener("click", () => {
    projectsExpanded = !projectsExpanded;
    updateCounts();
    writeProjectView("pushState");
    if (!projectsExpanded) expandProjects.scrollIntoView({ block: "center", behavior: "instant" });
  });
  addEventListener("popstate", () => { readProjectView(); updateCounts(); });

  // Reveal the target before native anchor navigation; also handle history and direct URLs.
  function revealTarget(hash, scroll = false) {
    if (!hash || hash === "#") return;
    let id;
    try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
    const target = document.getElementById(id);
    if (!target) return;
    const project = target.closest('[data-collection="projects"] [data-category]');
    if (project?.hidden) resetProjects();
    const publication = target.closest('[data-collection="publications"] [data-category]');
    if (publication?.hidden) {
      filterState.publications = "all";
      document.querySelectorAll('[data-filter-group="publications"] button').forEach(button => {
        button.setAttribute("aria-pressed", String(button.dataset.filter === "all"));
      });
      updateCounts();
    }
    for (let parent = target.parentElement; parent; parent = parent.parentElement) {
      if (parent.tagName === "DETAILS") parent.open = true;
    }
    (project || target).classList.add("is-visible");
    if (scroll) requestAnimationFrame(() => {
      // A deep link into a project should leave its tab controls in view.
      const showcase = target.closest(".folio-home #work .hero-showcase");
      const section = showcase?.closest("#work");
      (section || target).scrollIntoView({ block: "start", behavior: "instant" });
      const currentTab = showcase?.querySelector('[role="tab"][aria-selected="true"]');
      if (currentTab && !currentTab.hidden) {
        currentTab.focus({preventScroll:true});
        return;
      }
      if (!target.matches('a,button,input,select,textarea,summary,[tabindex]')) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    });
  }
  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href^="#"]');
    if (link) revealTarget(link.hash, link.hash === location.hash);
  });
  addEventListener("hashchange", () => revealTarget(location.hash, true));

  // A collapsed video gallery must not leave audio playing off screen.
  document.querySelectorAll("details.portfolio-depth").forEach(detail => {
    detail.addEventListener("toggle", () => {
      if (!detail.open) detail.querySelectorAll("video").forEach(video => video.pause());
    });
  });

  document.querySelectorAll("[data-video-gallery]").forEach(gallery => {
    const tabList = gallery.querySelector("[data-video-tabs]");
    const tabs = [...gallery.querySelectorAll("[data-video-tab]")];
    const panels = [...gallery.querySelectorAll("[data-video-panel]")];
    function pauseVideo(video) {
      if (video && !video.paused) video.pause();
    }
    function selectFilm(index, focus = false, historyMode = null) {
      tabs.forEach((tab, i) => {
        const selected = i === index;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        const panel = panels.find(item => item.id === tab.dataset.videoTab);
        panel.hidden = !selected;
        if (!selected) pauseVideo(panel.querySelector("video"));
      });
      if (focus) tabs[index].focus();
      if (historyMode) {
        const url = new URL(location.href);
        url.hash = tabs[index].dataset.videoTab;
        if (url.href !== location.href) {
          try { history[historyMode](history.state, "", url); } catch { /* Playback still works. */ }
        }
      }
    }
    tabs.forEach((tab, index) => {
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", tab.dataset.videoTab);
      const panel = panels.find(item => item.id === tab.dataset.videoTab);
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", tab.id);
      panel.tabIndex = 0;
      tab.addEventListener("click", () => selectFilm(index, false, "pushState"));
      tab.addEventListener("keydown", event => {
        let next;
        if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
        if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
        if (event.key === "Home") next = 0;
        if (event.key === "End") next = tabs.length - 1;
        if (next === undefined) return;
        event.preventDefault();
        selectFilm(next, true, "replaceState");
      });
    });
    gallery.querySelectorAll("video").forEach(video => {
      video.addEventListener("play", () => {
        gallery.querySelectorAll("video").forEach(other => { if (other !== video) pauseVideo(other); });
      });
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) gallery.querySelectorAll("video").forEach(pauseVideo);
    });
    tabList.setAttribute("role", "tablist");
    tabList.hidden = false;
    gallery.dataset.enhanced = "true";
    function selectLinkedFilm(hash = location.hash) {
      let id;
      try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
      const target = document.getElementById(id);
      const panel = target?.closest("[data-video-panel]");
      const index = tabs.findIndex(tab => tab.id === id || tab.dataset.videoTab === panel?.id);
      if (index >= 0) selectFilm(index);
    }
    selectFilm(0);
    selectLinkedFilm();
    addEventListener("hashchange", () => selectLinkedFilm());
    addEventListener("popstate", () => selectLinkedFilm());
    document.addEventListener("click", event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest('a[href^="#"]');
      if (link) selectLinkedFilm(link.hash);
    });
  });

  const navigation = document.getElementById(menu?.getAttribute("aria-controls"));
  function closeMenu() {
    const focusedInNavigation = navigation?.contains(document.activeElement);
    if (header) header.dataset.open = "false";
    menu?.setAttribute("aria-expanded", "false");
    // Closing must not leave focus on a link hidden by the mobile menu.
    if (focusedInNavigation && !navigation.getClientRects().length) menu?.focus({ preventScroll: true });
  }
  menu?.addEventListener("click", () => {
    const open = menu.getAttribute("aria-expanded") !== "true";
    menu.setAttribute("aria-expanded", String(open));
    header.dataset.open = String(open);
    if (open) navigation?.querySelector("a[href]")?.focus({ preventScroll: true });
  });
  document.querySelectorAll(".nav-links a").forEach(a => a.addEventListener("click", closeMenu));
  document.addEventListener("click", event => {
    if (header?.dataset.open === "true" && !menu?.contains(event.target) && !navigation?.contains(event.target)) closeMenu();
  });
  header?.addEventListener("focusout", event => {
    if (event.relatedTarget && !header.contains(event.relatedTarget)) closeMenu();
  });
  addEventListener("resize", () => {
    if (menu && getComputedStyle(menu).display === "none") closeMenu();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && header?.dataset.open === "true") { closeMenu(); menu?.focus(); }
  });
  let printDetails = [];
  let printHiddenItems = [];
  let printing = false;
  addEventListener("beforeprint", () => {
    if (printing) return;
    printing = true;
    printDetails = [...document.querySelectorAll("details")].map(element => [element, element.open]);
    printDetails.forEach(([element]) => { element.open = true; });
    printHiddenItems = [...document.querySelectorAll('[data-collection]:not([data-collection="projects"]) [data-category][hidden], [data-desk-note][hidden]')];
    printHiddenItems.forEach(element => { element.hidden = false; });
  });
  addEventListener("afterprint", () => {
    document.body.classList.remove("print-projects");
    if (!printing) return;
    printDetails.forEach(([element, open]) => { element.open = open; });
    printDetails = [];
    printHiddenItems.forEach(element => { element.hidden = true; });
    printHiddenItems = [];
    printing = false;
  });
  document.querySelector("[data-print]")?.addEventListener("click", () => window.print());
  printProjects?.addEventListener("click", async () => {
    // The browser may skip off-screen lazy images during printing.
    const images = [...document.querySelectorAll("#project-results article:not([hidden]) img")];
    printProjects.disabled = true;
    try {
      await Promise.race([
        Promise.allSettled(images.map(image => {
          image.loading = "eager";
          return image.decode();
        })),
        new Promise(resolve => setTimeout(resolve, 3000))
      ]);
    } finally { printProjects.disabled = false; }
    if (printProjects.hidden || document.hidden) return;
    document.body.classList.add("print-projects");
    try { window.print(); }
    finally { if (!printing) document.body.classList.remove("print-projects"); }
  });
  document.querySelector(".back-top")?.addEventListener("click", () => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.readerMotion === "reduce";
    const main = document.querySelector("main");
    if (main) { if (!main.hasAttribute("tabindex")) main.tabIndex = -1; main.focus({ preventScroll: true }); }
    window.scrollTo({ top: 0, behavior: reduce ? "instant" : "smooth" });
  });

  const lightbox = document.querySelector(".lightbox");
  if (lightbox) {
    const caption = lightbox.querySelector("p");
    const status = document.createElement("p");
    status.className = "preview-status";
    status.setAttribute("role", "status");
    const actions = document.createElement("div");
    actions.className = "preview-actions";
    const retry = document.createElement("button");
    retry.type = "button"; retry.dataset.previewRetry = "";
    const original = document.createElement("a");
    original.target = "_blank"; original.rel = "noopener";
    actions.append(retry, original); lightbox.append(status, actions);
    let trigger = null, generation = 0, state = "idle";
    function updatePreviewText() {
      const zh = language === "zh";
      const description = trigger?.querySelector("img")?.alt || "";
      caption.textContent = description;
      lightbox.querySelector(".lightbox-image").alt = description;
      status.textContent = state === "loading" ? (zh ? "正在加载完整截图…" : "Loading full screenshot…")
        : state === "error" ? (zh ? "截图未能加载，请重试或打开原图。" : "The screenshot could not load. Retry or open the original.") : "";
      status.hidden = state !== "loading" && state !== "error";
      retry.hidden = state !== "error";
      retry.textContent = zh ? "重新加载" : "Retry image";
      original.textContent = zh ? "在新标签页打开原图 ↗" : "Open original in a new tab ↗";
    }
    function loadPreview() {
      const version = ++generation;
      state = "loading"; updatePreviewText();
      // A fresh image owns its callbacks; a late earlier request cannot update a new preview.
      const image = document.createElement("img");
      image.className = "lightbox-image"; image.hidden = true;
      image.alt = trigger.querySelector("img")?.alt || "";
      lightbox.querySelector(".lightbox-image").replaceWith(image);
      const finish = next => {
        if (version !== generation || !lightbox.open) return;
        state = next; image.hidden = next !== "ready"; updatePreviewText();
        // Retry disappears after success; keep keyboard focus inside the modal.
        if (next === "ready" && document.activeElement === retry) original.focus();
      };
      image.addEventListener("load", () => finish("ready"), { once: true });
      image.addEventListener("error", () => finish("error"), { once: true });
      original.href = trigger.dataset.preview;
      image.src = trigger.dataset.preview;
    }
    document.querySelectorAll("[data-preview]").forEach(button => {
      button.addEventListener("click", () => {
        trigger = button;
        if (!lightbox.open) lightbox.showModal();
        loadPreview();
      });
    });
    retry.addEventListener("click", () => { lightbox.querySelector(".lightbox-close").focus(); loadPreview(); });
    lightbox.addEventListener("close", () => {
      if (lightbox.open) return; // A queued close event may belong to an earlier preview.
      ++generation; state = "idle"; trigger?.focus({ preventScroll: true });
    });
    document.addEventListener("portfolio-language-change", () => { if (lightbox.open) updatePreviewText(); });
  }
  lightbox?.querySelector(".lightbox-close").addEventListener("click", () => lightbox.close());
  lightbox?.addEventListener("click", event => { if (event.target === lightbox) lightbox.close(); });

  let queued = false;
  function scrollState() {
    const max = document.documentElement.scrollHeight - innerHeight;
    if (progress) progress.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    document.querySelector(".back-top")?.classList.toggle("shown", scrollY > 500);
    queued = false;
  }
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(scrollState); } }, { passive: true });
  addEventListener("resize", scrollState);
  scrollState();
  if ("IntersectionObserver" in window) {
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    if (!reducedMotion.matches) {
      const reveal = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          reveal.unobserve(entry.target);
        });
      }, { threshold: 0.08 });
      document.documentElement.classList.add("js");
      document.querySelectorAll(".project-item, .demo-entry, .note-entry").forEach(item => {
        item.classList.add("reveal-ready");
        reveal.observe(item);
      });
      reducedMotion.addEventListener("change", event => {
        if (event.matches) document.querySelectorAll(".reveal-ready").forEach(item => item.classList.add("is-visible"));
      });
    }
    const links = [...document.querySelectorAll('.nav-links a[href^="#"]')];
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        links.forEach(link => {
          if (link.hash === `#${entry.target.id}`) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        });
      });
    }, { rootMargin: "-15% 0px -65% 0px" });
    if (!document.querySelector("[data-browse-progress]")) links.forEach(link => { const section = document.querySelector(link.hash); if (section) observer.observe(section); });
  }
  revealTarget(location.hash, Boolean(location.hash));
})();
