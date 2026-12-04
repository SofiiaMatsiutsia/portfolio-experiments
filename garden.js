(() => {
  const grid = document.querySelector(".ideas-grid");
  if (!grid) return;

  // Keep the authored collection separate from its displayed blocks. Several
  // standalone artworks can share one fan without changing the entry counts.
  const sourceCards = Array.from(grid.querySelectorAll(":scope > .idea-card"));
  const sourceCounts = new Map([["all", sourceCards.length]]);
  sourceCards.forEach(card => {
    const category = card.dataset.category;
    sourceCounts.set(category, (sourceCounts.get(category) || 0) + 1);
    card.dataset.entryCount = "1";
  });

  function mediaStack(card) {
    return card.querySelector(".idea-card__images, .idea-media-stack");
  }

  function mediaImages(card) {
    return Array.from(mediaStack(card)?.querySelectorAll(":scope > img") || []);
  }

  const singletons = sourceCards.filter(card => card.dataset.category === "media" && mediaImages(card).length === 1);
  const combined = singletons[0];
  const mergedCards = new Set(singletons.slice(1));
  if (combined) {
    const stack = mediaStack(combined);
    singletons.slice(1).forEach(card => {
      stack.append(...mediaImages(card));
      card.remove();
    });
    combined.dataset.entryCount = String(singletons.length);
    if (singletons.length > 1) {
      const title = combined.querySelector("h2");
      if (title) title.textContent = "Media";
      combined.setAttribute("aria-label", "Preview media studies");
    }
  }

  const cards = sourceCards.filter(card => !mergedCards.has(card));
  cards.filter(card => card.dataset.category === "media").forEach(card => {
    const stack = mediaStack(card);
    const images = mediaImages(card);
    card.dataset.mediaCount = String(images.length);
    card.classList.toggle("idea-card--group", images.length > 1);
    stack?.style.setProperty("--media-count", String(images.length));
    images.forEach((image, index) => {
      const offset = images.length > 1 ? index * 2 / (images.length - 1) - 1 : 0;
      image.style.setProperty("--media-index", String(index));
      image.style.setProperty("--media-offset", String(offset));
    });
  });
  const filters = document.querySelector(".ideas-filters");
  const controls = document.querySelector(".ideas-controls");
  const buttons = Array.from(filters.querySelectorAll("[data-filter]"));
  const indicator = filters.querySelector(".ideas-indicator");
  const status = document.getElementById("ideas-status");
  const footer = document.querySelector(".ideas-footer");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let activeFilter = "all";
  let requestedFilter = activeFilter;
  let contentAnimation;
  let footerAnimation;
  let layoutFrame = 0;
  let controlsFrame = 0;
  let previewOpen = false;

  const videoController = window.createPreviewVideoController?.(grid, {
    visibleRatio: 0.01,
    loop: true,
    resetManualOnMotionChange: true,
    canPlay: clip => !previewOpen && !clip.closest(".idea-card")?.hidden,
  });

  function visibleCards() {
    return cards.filter(card => !card.hidden);
  }

  function mixedCards() {
    const regular = cards.filter(card => card.dataset.category !== "media");
    const media = cards.filter(card => card.dataset.category === "media");
    const mixed = [];
    let mediaIndex = 0;
    for (let index = 0; index < regular.length; index += 2) {
      mixed.push(...regular.slice(index, index + 2));
      if (mediaIndex < media.length) mixed.push(media[mediaIndex++]);
    }
    return mixed.concat(media.slice(mediaIndex));
  }

  function orderCards(visible) {
    const ordered = visible.concat(cards.filter(card => card.hidden));
    const current = Array.from(grid.querySelectorAll(":scope > .idea-card"));
    const focused = document.activeElement;
    const restoreFocus = focused && grid.contains(focused);
    ordered.forEach((card, index) => {
      if (current[index] === card) return;
      grid.insertBefore(card, current[index] || null);
      current.splice(current.indexOf(card), 1);
      current.splice(index, 0, card);
    });
    // Moving a focused node can blur it in browsers that do not preserve focus
    // during DOM moves. Its identity and the gallery's opener stay unchanged.
    if (restoreFocus && focused.isConnected && document.activeElement !== focused) {
      focused.focus({ preventScroll: true });
    }
  }

  function syncVideoPlayback() {
    videoController?.sync();
  }

  function moveIndicator() {
    const selectedButton = buttons.find(button => button.dataset.filter === activeFilter);
    // Clip a full-size white surface instead of stretching its rounded corners.
    // The indicator is inset 2px from the filter track on every side.
    const left = selectedButton.offsetLeft - 2;
    const right = filters.clientWidth - 4 - left - selectedButton.offsetWidth;
    indicator.style.clipPath = `inset(0 ${right}px 0 ${left}px round 8px)`;
  }

  function fitControls() {
    if (!controls) return;
    controls.classList.add("is-fitting");
    controls.classList.remove("is-compact");
    const controlStyle = getComputedStyle(controls);
    if (controlStyle.position === "fixed") {
      // Probe the complete labelled group before choosing its final state.
      // This runs on resize/font changes, so real text widths determine fit.
      const backWidth = controls.querySelector(".ideas-back")?.offsetWidth || 0;
      const gap = parseFloat(controlStyle.columnGap) || 0;
      const requiredWidth = filters.getBoundingClientRect().width + (backWidth ? backWidth + gap : 0);
      controls.classList.toggle("is-compact", requiredWidth > controls.clientWidth - 1);
    }
    moveIndicator();
    // Commit the resized indicator while transitions are disabled. Filtering
    // still uses its regular transition after this synchronous fit pass.
    getComputedStyle(indicator).clipPath;
    controls.classList.remove("is-fitting");
  }

  function scheduleControlsFit() {
    if (controlsFrame || !controls) return;
    controlsFrame = requestAnimationFrame(() => {
      controlsFrame = 0;
      fitControls();
    });
  }

  function arrange() {
    layoutFrame = 0;
    const visible = activeFilter === "all" ? mixedCards() : visibleCards();
    // CSS owns the breakpoints, including the no-script grid fallback.
    const gridStyle = getComputedStyle(grid);
    const columns = parseInt(gridStyle.getPropertyValue("--ideas-columns"), 10) || 1;
    const equalColumns = grid.dataset.columnMode === "equal";
    const desktopAll = activeFilter === "all" && columns >= 3 && !equalColumns;
    grid.dataset.layout = activeFilter !== "all" ? "filtered" : equalColumns ? "equal-all" : desktopAll ? "desktop-all" : "mixed-all";
    cards.forEach(card => {
      const wide = !equalColumns && activeFilter === "all" && columns > 1 && !card.hidden && card.dataset.category === "prototype" &&
        card.classList.contains("idea-card--landscape");
      card.classList.toggle("is-wide", wide);
    });
    if (columns === 1) {
      grid.classList.remove("is-positioned");
      grid.style.height = "";
      cards.forEach(card => {
        card.style.width = "";
        card.style.left = "";
        card.style.top = "";
      });
      orderCards(visible);
      moveIndicator();
      syncVideoPlayback();
      return;
    }

    const parsedGap = parseFloat(gridStyle.getPropertyValue("--ideas-gap"));
    const gap = Number.isFinite(parsedGap) ? parsedGap : 20;
    const parsedMediaGap = parseFloat(gridStyle.getPropertyValue("--ideas-media-gap"));
    const mediaGap = Number.isFinite(parsedMediaGap) ? parsedMediaGap : gap;
    const width = (grid.clientWidth - gap * (columns - 1)) / columns;
    grid.classList.add("is-positioned");
    visible.forEach(card => {
      const span = card.classList.contains("is-wide") ? 2 : 1;
      card.style.width = `${width * span + gap * (span - 1)}px`;
    });

    const positions = new Map();
    function place(list, laneColumns, offset = 0, verticalGap = gap) {
      const heights = Array(laneColumns).fill(0);
      list.forEach(card => {
        const span = card.classList.contains("is-wide") ? Math.min(2, laneColumns) : 1;
        let column = 0;
        let top = Infinity;
        for (let candidate = 0; candidate <= laneColumns - span; candidate++) {
          const candidateTop = Math.max(...heights.slice(candidate, candidate + span));
          if (candidateTop < top) {
            top = candidateTop;
            column = candidate;
          }
        }
        const left = (column + offset) * (width + gap);
        card.style.left = `${left}px`;
        card.style.top = `${top}px`;
        positions.set(card, { left, top });
        const bottom = top + card.offsetHeight + verticalGap;
        for (let index = column; index < column + span; index++) heights[index] = bottom;
      });
      return Math.max(0, ...heights) - (list.length ? verticalGap : 0);
    }

    let height;
    let ordered = visible;
    if (desktopAll) {
      const regular = visible.filter(card => card.dataset.category !== "media");
      const media = visible.filter(card => card.dataset.category === "media");
      height = Math.max(place(regular, 2), place(media, 1, 2, mediaGap));
      // The two independent lanes still expose the same top-to-bottom,
      // left-to-right order to keyboard users as they do visually.
      ordered = visible.slice().sort((first, second) => {
        const a = positions.get(first);
        const b = positions.get(second);
        return a.top - b.top || a.left - b.left;
      });
    } else {
      height = place(visible, columns);
    }
    grid.style.height = `${height}px`;
    orderCards(ordered);
    moveIndicator();
    syncVideoPlayback();
  }

  function scheduleLayout() {
    if (!layoutFrame) layoutFrame = requestAnimationFrame(arrange);
  }

  buttons.forEach(button => {
    const category = button.dataset.filter;
    const count = sourceCounts.get(category) || 0;
    const counter = button.querySelector("[data-filter-count]");
    if (counter) {
      const text = counter.querySelector("span") || counter;
      text.textContent = count;
      counter.dataset.label = count;
    }
    const label = category[0].toUpperCase() + category.slice(1);
    button.setAttribute("aria-label", `${label}, ${count} ${count === 1 ? "entry" : "entries"}`);
    button.setAttribute("aria-pressed", String(category === activeFilter));
    button.addEventListener("click", event => filter(category, event.detail > 0));
    button.addEventListener("keydown", event => {
      const index = buttons.indexOf(button);
      let target;
      if (event.key === "ArrowRight") target = (index + 1) % buttons.length;
      else if (event.key === "ArrowLeft") target = (index + buttons.length - 1) % buttons.length;
      else if (event.key === "Home") target = 0;
      else if (event.key === "End") target = buttons.length - 1;
      else return;
      event.preventDefault();
      buttons[target].focus({ preventScroll: true });
      filter(buttons[target].dataset.filter);
    });
  });

  function applyFilter(category) {
    activeFilter = category;
    cards.forEach(card => { card.hidden = category !== "all" && card.dataset.category !== category; });
    buttons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.filter === category)));
    arrange();
    const count = sourceCounts.get(category) || 0;
    if (status) status.textContent = `${count} ${count === 1 ? "entry" : "entries"} shown${category === "all" ? "" : ` in ${category}`}.`;

    // Bottom controls remain useful after browsing a long collection.
    const gridTop = grid.getBoundingClientRect().top;
    if (gridTop < 0) window.scrollTo({ top: Math.max(0, scrollY + gridTop - 24), behavior: "instant" });
    // Filters deliberately do not write browser history; Back leaves this page.
  }

  function cancelContentMotion() {
    contentAnimation?.cancel();
    footerAnimation?.cancel();
    contentAnimation = null;
    footerAnimation = null;
  }

  function animateContent(frames, duration, onFinish) {
    const options = {
      duration,
      easing: "cubic-bezier(.22, 1, .36, 1)",
      fill: "both",
    };
    const animation = grid.animate(frames, options);
    footerAnimation = footer?.animate?.(frames, options);
    contentAnimation = animation;
    animation.finished.then(() => {
      if (contentAnimation !== animation) return;
      cancelContentMotion();
      onFinish?.();
    }).catch(() => {});
  }

  function filter(category, animate = false) {
    if (category === requestedFilter && (animate || category === activeFilter)) return;
    requestedFilter = category;
    const opacity = contentAnimation ? getComputedStyle(grid).opacity : "1";
    cancelContentMotion();
    if (!animate || reducedMotion.matches || typeof grid.animate !== "function") {
      applyFilter(category);
      return;
    }
    if (category === activeFilter) {
      animateContent([{ opacity }, { opacity: 1 }], 140);
      return;
    }
    // Change the masonry only after it is invisible, then reveal the new
    // collection. Retargeting starts at the current opacity, never a dim flash.
    animateContent([{ opacity }, { opacity: 0 }], 80, () => {
      applyFilter(category);
      animateContent([{ opacity: 0 }, { opacity: 1 }], 140);
    });
  }

  const back = document.querySelector(".ideas-back");
  back?.addEventListener("click", event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    let previousPage;
    try { previousPage = new URL(document.referrer); } catch { return; }
    const sameExperiment = previousPage.pathname.replace(/\.html$/, "").replace(/\/$/, "") === location.pathname.replace(/\.html$/, "").replace(/\/$/, "");
    if (previousPage.origin !== location.origin || sameExperiment || history.length < 2) return;
    event.preventDefault();
    history.back();
  });

  if (typeof ResizeObserver === "function") {
    let gridWidth = -1;
    new ResizeObserver(() => {
      if (grid.clientWidth !== gridWidth) {
        gridWidth = grid.clientWidth;
        scheduleLayout();
      }
    }).observe(grid);
    const cardObserver = new ResizeObserver(scheduleLayout);
    cards.forEach(card => cardObserver.observe(card));
    new ResizeObserver(moveIndicator).observe(filters);
    if (controls) new ResizeObserver(scheduleControlsFit).observe(controls);
  }
  window.addEventListener("resize", scheduleLayout, { passive: true });
  window.addEventListener("resize", scheduleControlsFit, { passive: true });
  grid.addEventListener("garden:layout", scheduleLayout);
  document.fonts?.ready.then(scheduleLayout);
  document.fonts?.ready.then(scheduleControlsFit);
  document.fonts?.addEventListener?.("loadingdone", scheduleControlsFit);
  grid.querySelectorAll("img").forEach(image => image.addEventListener("load", scheduleLayout, { once: true }));
  grid.querySelectorAll("video").forEach(video => video.addEventListener("loadedmetadata", scheduleLayout));
  fitControls();
  arrange();

  reducedMotion.addEventListener("change", () => {
    if (!reducedMotion.matches) return;
    cancelContentMotion();
    if (activeFilter !== requestedFilter) applyFilter(requestedFilter);
  });

  window.createImageGallery?.({
    gallery: document.querySelector("#garden-gallery"),
    triggers: grid.querySelectorAll(":scope > [data-preview]"),
    getImages: card => Array.from(card.querySelectorAll(".idea-card__images > img, .idea-media-stack > img, .idea-card__cover > img")),
    getTitle: card => card.querySelector("h2")?.textContent || "Artwork",
    onOpen() {
      previewOpen = true;
      syncVideoPlayback();
    },
    onClose() {
      previewOpen = false;
      syncVideoPlayback();
    },
  });
})();
