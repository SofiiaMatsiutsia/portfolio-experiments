(() => {
  const clips = document.querySelectorAll(".preview-play-media");
  if (!clips.length || !("IntersectionObserver" in window)) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const hover = window.matchMedia("(hover: hover) and (pointer: fine)");
  const visibleRatio = 0.25;
  const players = new Map();
  let revealedClip = null;

  function revealControls(clip) {
    if (revealedClip === clip) return;
    revealedClip?.classList.remove("is-controls-revealed");
    revealedClip = clip;
    revealedClip?.classList.add("is-controls-revealed");
  }

  function syncPlayback(player) {
    const { video, visible, manualPlayback } = player;
    const shouldPlay = manualPlayback ?? !reducedMotion.matches;
    if (!visible || document.hidden || !shouldPlay || video.ended) {
      video.pause();
    } else if (video.paused) {
      video.play().catch(() => {});
    }
  }

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const player = players.get(entry.target);
      player.visible = entry.intersectionRatio >= visibleRatio;
      if (player.visible) player.video.preload = "metadata";
      else if (entry.target === revealedClip) revealControls(null);
      syncPlayback(player);
    }
  }, { threshold: visibleRatio });

  for (const clip of clips) {
    const video = clip.querySelector("video");
    const toggle = clip.querySelector("[data-play-toggle]");
    const seek = clip.querySelector("[data-play-seek]");
    const seekBar = seek.parentElement;
    const title = document.getElementById(video.getAttribute("aria-labelledby")).textContent;
    const player = { video, visible: false, manualPlayback: undefined };

    function syncToggle() {
      const playing = !video.paused && !video.ended;
      clip.classList.toggle("is-playing", playing);
      toggle.setAttribute("aria-label", `${playing ? "Pause" : "Play"} ${title}`);
    }

    function syncSeek() {
      const duration = video.duration;
      seek.disabled = !Number.isFinite(duration) || duration <= 0;
      if (seek.disabled) return;
      seek.max = duration;
      seek.value = video.currentTime;
      seekBar.style.setProperty("--play-progress", `${100 * video.currentTime / duration}%`);
      seek.setAttribute("aria-valuetext", `${Math.floor(video.currentTime)} of ${Math.floor(duration)} seconds`);
    }

    toggle.addEventListener("click", (event) => {
      if (event.pointerType === "touch" || (!hover.matches && event.detail > 0)) revealControls(clip);
      player.manualPlayback = video.paused || video.ended;
      if (player.manualPlayback) video.play().catch(() => {});
      else video.pause();
    });
    seek.setAttribute("aria-label", `Seek ${title}`);
    seek.addEventListener("input", () => {
      video.currentTime = seek.valueAsNumber;
      syncSeek();
    });

    video.addEventListener("play", syncToggle);
    video.addEventListener("pause", syncToggle);
    video.addEventListener("ended", () => {
      player.manualPlayback = false;
      syncToggle();
    });
    video.addEventListener("durationchange", syncSeek);
    video.addEventListener("timeupdate", syncSeek);

    syncToggle();
    syncSeek();
    video.controls = false;
    toggle.hidden = false;
    seekBar.hidden = false;
    players.set(clip, player);
    observer.observe(clip);
  }

  function syncPlayers() {
    for (const player of players.values()) syncPlayback(player);
  }

  document.addEventListener("pointerdown", (event) => {
    if (revealedClip && !revealedClip.contains(event.target)) revealControls(null);
  });
  document.addEventListener("visibilitychange", syncPlayers);
  reducedMotion.addEventListener("change", syncPlayers);
})();

(() => {
  const control = document.querySelector("[data-preview-contact-control]");
  if (!control || control.hidden || typeof copyContactEmail !== "function") return;

  const fallback = control.querySelector("[data-preview-contact-fallback]");
  const button = control.querySelector("[data-preview-contact]");
  const flyout = control.querySelector(".preview-contact__flyout");
  const details = flyout.querySelector(".preview-contact__details");
  const copyButton = flyout.querySelector("[data-preview-contact-copy]");
  const address = control.querySelector("[data-preview-contact-address]");
  const value = control.querySelector("[data-preview-contact-value]");
  const status = document.querySelector("[data-preview-contact-status]");
  const hover = window.matchMedia("(hover: hover) and (pointer: fine)");
  let resetTimer;
  let busy = false;

  address.textContent = CONTACT_EMAIL;
  value.value = CONTACT_EMAIL;
  fallback.hidden = true;
  button.hidden = false;
  flyout.hidden = false;

  function syncWidth() {
    // Measure the full text row independently of the animated pill.
    const width = details.offsetWidth;
    if (width) control.style.setProperty("--preview-contact-open-width", `${width + 2}px`);
  }

  syncWidth();
  new ResizeObserver(syncWidth).observe(details);

  function resetFeedback() {
    control.classList.remove("is-contact-feedback", "is-contact-copied", "is-contact-failed");
    value.hidden = true;
  }

  function closeFailure() {
    if (control.matches(".is-contact-failed:not(.is-contact-hovered, :has(:focus-visible))")) resetFeedback();
  }

  async function copyEmail(event) {
    if (busy) return;
    const target = event.currentTarget;
    const tap = !hover.matches || event.pointerType === "touch";
    busy = true;
    window.clearTimeout(resetTimer);
    control.classList.remove("is-contact-copied");
    control.classList.toggle("is-contact-feedback", tap);
    status.textContent = "";

    const copied = await copyContactEmail(target);
    busy = false;
    control.classList.toggle("is-contact-copied", copied);
    control.classList.toggle("is-contact-failed", !copied);
    if (copied && document.activeElement === value) target.focus({ preventScroll: true });
    value.hidden = copied;
    status.textContent = copied ? "Email address copied" : `Couldn’t copy. Email me at ${CONTACT_EMAIL}`;

    if (copied) resetTimer = window.setTimeout(resetFeedback, 1600);
    else if (!tap) closeFailure();
  }

  control.addEventListener("pointerenter", (event) => {
    if (hover.matches && event.pointerType !== "touch") control.classList.add("is-contact-hovered");
  });
  control.addEventListener("pointerleave", () => {
    control.classList.remove("is-contact-hovered");
    closeFailure();
  });
  hover.addEventListener("change", () => {
    if (!hover.matches) control.classList.remove("is-contact-hovered");
  });
  control.addEventListener("focusout", (event) => {
    if (!control.contains(event.relatedTarget)) queueMicrotask(closeFailure);
  });
  button.addEventListener("click", copyEmail);
  copyButton.addEventListener("click", copyEmail);
})();

(() => {
  const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
  const hover = window.matchMedia("(hover: hover) and (pointer: fine)");
  const workCovers = new Map();
  let suspended = false;

  function prepareCover(template) {
    if (!template.isConnected) return;
    const cover = template.content.firstElementChild.cloneNode(true);
    template.replaceWith(cover);
    if (!cover.classList.contains("preview-project-animation")) return;
    Promise.all([...cover.querySelectorAll("img")].map((image) => image.decode())).then(() => {
      cover.setAttribute("data-ready", "");
    }).catch(() => {
      // The original poster remains visible if a full-resolution frame fails.
    });
  }

  function syncCover({ media, template, visible }) {
    const active = visible && motion.matches && !document.hidden && !suspended;
    if (active) prepareCover(template);
    media.toggleAttribute("data-preview-active", active);
  }

  const coverObserver = new IntersectionObserver((entries) => {
    entries.forEach(({ intersectionRatio, target }) => {
      const cover = workCovers.get(target);
      cover.visible = intersectionRatio >= 0.25;
      syncCover(cover);
    });
  }, { threshold: 0.25 });

  document.querySelectorAll("[data-preview-cover]").forEach((template) => {
    const media = template.parentElement;
    workCovers.set(media, { media, template, visible: false });
    coverObserver.observe(media);
  });

  const syncWorkCovers = () => workCovers.forEach(syncCover);
  motion.addEventListener("change", syncWorkCovers);
  document.addEventListener("visibilitychange", syncWorkCovers);
  window.addEventListener("pagehide", () => {
    suspended = true;
    syncWorkCovers();
  });
  window.addEventListener("pageshow", () => {
    suspended = false;
    syncWorkCovers();
  });

  document.querySelectorAll(".preview-quote blockquote").forEach((quote) => {
    function prepareTyping(event) {
      if (!motion.matches || !hover.matches || event.pointerType === "touch") return;
      quote.removeEventListener("pointerenter", prepareTyping);
      const paragraphs = [...quote.querySelectorAll("p")];
      const letters = paragraphs.map((paragraph) => Array.from(paragraph.textContent));
      const total = letters.reduce((sum, line) => sum + line.length, 0);
      const interval = Math.min(6, 500 / Math.max(1, total));
      quote.style.setProperty("--preview-typing-duration", `${total * interval + 24}ms`);
      let offset = 0;

      paragraphs.forEach((paragraph, index) => {
        const original = document.createElement("span");
        original.className = "preview-quote__text";
        original.append(...paragraph.childNodes);
        const typing = document.createElement("span");
        typing.className = "preview-quote__typing";
        typing.setAttribute("aria-hidden", "true");
        typing.append(...letters[index].map((letter, position) => {
          const span = document.createElement("span");
          span.style.setProperty("--preview-letter-delay", `${(offset + position) * interval}ms`);
          span.textContent = letter;
          return span;
        }));
        paragraph.append(original, typing);
        offset += letters[index].length;
      });
    }

    quote.addEventListener("pointerenter", prepareTyping);
  });
})();

(() => {
  const compact = window.matchMedia("(max-width: 1024px)");

  document.querySelectorAll("[data-preview-scroll-rail]").forEach((rail) => {
    const frame = rail.parentElement;

    function syncEdges() {
      const end = rail.scrollWidth - rail.clientWidth;
      const position = Math.abs(rail.scrollLeft);
      frame.toggleAttribute("data-scroll-before", compact.matches && position > 1);
      frame.toggleAttribute("data-scroll-after", compact.matches && position < end - 1);
    }

    function syncLayout() {
      if (compact.matches) rail.tabIndex = 0;
      else rail.removeAttribute("tabindex");
      syncEdges();
    }

    rail.addEventListener("scroll", syncEdges, { passive: true });
    compact.addEventListener("change", syncLayout);
    new ResizeObserver(syncEdges).observe(rail);
    syncLayout();
  });
})();

(() => {
  const menuLogo = document.querySelector(".menu-overlay__logo");
  if (menuLogo) {
    menuLogo.setAttribute("href", "#top");
    menuLogo.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "auto" }));
  }

  const gallery = document.querySelector("#visual-gallery");
  if (!gallery || typeof gallery.showModal !== "function") return;

  const panel = gallery.querySelector(".preview-gallery__panel");
  const title = gallery.querySelector("[data-gallery-title-output]");
  const closeButton = gallery.querySelector("[data-gallery-close]");
  const artwork = gallery.querySelector("[data-gallery-active]");
  const transitionImage = gallery.querySelector(".preview-gallery__transition");
  const thumbnails = gallery.querySelector("[data-gallery-thumbnails]");
  const status = gallery.querySelector("[data-gallery-status]");
  const imageLink = gallery.querySelector("[data-gallery-image-link]");
  const controls = [title, closeButton, thumbnails];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const easing = "cubic-bezier(0.25, 0.6, 0.35, 1)";
  const settledFrame = {
    transform: "translate(0px, 0px) rotate(0deg) translate(0px, 0px) scale(1)",
    clipPath: "inset(0px 0px 0px 0px round 4px)",
  };
  const canAnimate = typeof panel.animate === "function";
  let collection = [];
  let opener;
  let activeIndex = 0;
  let requestedIndex = 0;
  let requestVersion = 0;
  let animations = [];
  let closing = false;
  let swapping = false;
  let pressedBackdrop = false;

  function getUrl(image) {
    return image.currentSrc || image.src;
  }

  function stopMotion() {
    animations.forEach((animation) => animation.cancel());
    animations = [];
    swapping = false;
    transitionImage.hidden = true;
    gallery.classList.remove("is-morphing");
  }

  function play(target, keyframes, duration, options = {}) {
    const animation = target.animate(keyframes, { duration, easing, fill: "both", ...options });
    animations.push(animation);
    return animation;
  }

  function completeMotion(animation, onFinish) {
    animation.onfinish = () => {
      if (!animations.includes(animation)) return;
      stopMotion();
      onFinish?.();
    };
  }

  function syncImageState() {
    if (!gallery.open || !artwork.hasAttribute("src")) return;
    const ready = artwork.complete && artwork.currentSrc === artwork.src && artwork.naturalWidth > 0;
    const failed = artwork.complete && artwork.naturalWidth === 0;
    gallery.toggleAttribute("data-gallery-ready", ready);
    imageLink.hidden = !failed;
  }

  function setArtwork(index) {
    const source = collection[index];
    const sourceUrl = getUrl(source);
    const width = source.naturalWidth || Number(source.getAttribute("width"));
    const height = source.naturalHeight || Number(source.getAttribute("height"));
    activeIndex = index;
    artwork.alt = source.alt;
    artwork.width = width;
    artwork.height = height;
    panel.style.setProperty("--gallery-ratio", width / height);
    imageLink.href = sourceUrl;
    artwork.src = sourceUrl;
    syncImageState();

    Array.from(thumbnails.children).forEach((thumbnail, number) => {
      if (number === activeIndex) thumbnail.setAttribute("aria-current", "true");
      else thumbnail.removeAttribute("aria-current");
    });
    status.textContent = `Image ${activeIndex + 1} of ${collection.length}`;
  }

  function buildThumbnails() {
    const buttons = collection.map((source, index) => {
      const button = document.createElement("button");
      const thumbnail = document.createElement("img");
      button.type = "button";
      button.setAttribute("data-gallery-thumbnail", "");
      button.setAttribute("aria-label", `Image ${index + 1}: ${source.alt}`);
      thumbnail.alt = "";
      thumbnail.src = getUrl(source);
      thumbnail.width = source.getAttribute("width");
      thumbnail.height = source.getAttribute("height");
      thumbnail.decoding = "async";
      button.append(thumbnail);
      button.addEventListener("click", (event) => selectArtwork(index, event.detail > 0));
      return button;
    });
    thumbnails.replaceChildren(...buttons);
  }

  function placeTransition(url, bounds) {
    transitionImage.src = url;
    transitionImage.style.left = `${bounds.left}px`;
    transitionImage.style.top = `${bounds.top}px`;
    transitionImage.style.width = `${bounds.width}px`;
    transitionImage.style.height = `${bounds.height}px`;
    transitionImage.hidden = false;
  }

  function readStackPose(source) {
    const box = source.getBoundingClientRect();
    if (!box.width || !box.height || box.bottom <= 0 || box.top >= window.innerHeight) return;

    const rail = source.closest(".preview-art-grid");
    if (rail && getComputedStyle(rail).overflowX === "auto") {
      const { left, right } = rail.getBoundingClientRect();
      // The gallery transition image sits outside the rail's clipping area.
      if (box.left < left || box.right > right) return;
    }

    const style = getComputedStyle(source);
    const matrix = new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform);
    const [xPosition, yPosition] = style.objectPosition.split(" ").map(parseFloat);
    return {
      box,
      width: parseFloat(style.width),
      height: parseFloat(style.height),
      rotation: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI,
      radius: parseFloat(style.borderTopLeftRadius),
      xPosition,
      yPosition,
    };
  }

  function stackFrame(pose, fit) {
    if (!pose || !fit.width || !fit.height) return;

    const { box, width, height, rotation, radius, xPosition, yPosition } = pose;
    const scale = Math.max(width / fit.width, height / fit.height);
    const cropX = (width - fit.width * scale) * (xPosition / 100 - 0.5);
    const cropY = (height - fit.height * scale) * (yPosition / 100 - 0.5);
    const x = box.left + (box.width - fit.width) / 2 - fit.left;
    const y = box.top + (box.height - fit.height) / 2 - fit.top;
    // Keep the full image at a uniform scale and reveal the parts cropped by object-fit.
    const insetX = (fit.width - width / scale) / 2;
    const insetY = (fit.height - height / scale) / 2;
    const insets = [insetY - cropY / scale, insetX + cropX / scale, insetY + cropY / scale, insetX - cropX / scale]
      .map((inset) => `${Math.max(0, inset)}px`).join(" ");
    return {
      transform: `translate(${x}px, ${y}px) rotate(${rotation}deg) translate(${cropX}px, ${cropY}px) scale(${scale})`,
      clipPath: `inset(${insets} round ${radius / scale}px)`,
    };
  }

  function morphArtwork(source, fit, frames, duration, onFinish) {
    placeTransition(getUrl(source), fit);
    gallery.classList.add("is-morphing");
    completeMotion(play(transitionImage, frames, duration), onFinish);
  }

  function openGallery(trigger, images, event) {
    const clickedIndex = images.indexOf(event.target);
    const index = clickedIndex < 0 ? Math.min(1, images.length - 1) : clickedIndex;
    const source = images[index];
    opener = trigger;
    collection = images;
    requestedIndex = index;
    title.textContent = trigger.dataset.galleryTitle;
    title.lang = trigger.querySelector("[lang]")?.lang || "en";
    buildThumbnails();
    setArtwork(index);
    trigger.focus({ preventScroll: true });
    // Capture the visible pose before the modal dismisses the stack's hover and focus styles.
    const pose = canAnimate && !reducedMotion.matches && source.naturalWidth && readStackPose(source);
    document.documentElement.classList.add("is-gallery-open");
    gallery.showModal();
    syncImageState();
    closeButton.focus({ preventScroll: true });

    const fit = artwork.getBoundingClientRect();
    gallery.classList.add("is-visible");
    if (!canAnimate) return;

    const start = stackFrame(pose, fit);
    if (!start) {
      completeMotion(play(panel, [{ opacity: 0 }, { opacity: 1 }], 120));
      return;
    }

    controls.forEach((control) => play(control, [{ opacity: 0 }, { opacity: 1 }], 175, { delay: 70 }));
    morphArtwork(source, fit, [start, settledFrame], 290);
  }

  async function selectArtwork(index, animate) {
    if (!gallery.open || closing) return;
    index = (index + collection.length) % collection.length;
    if (index === requestedIndex && (animate || index === activeIndex)) return;
    requestedIndex = index;
    const version = ++requestVersion;
    if (index === activeIndex) return;

    const thumbnail = thumbnails.children[index].firstElementChild;
    const currentMotion = animate ? animations.at(-1) : undefined;
    // Keep both images visible until the current transition settles. The newest selection wins.
    await Promise.all([
      thumbnail.decode?.().catch(() => {}),
      currentMotion?.finished.catch(() => {}),
    ]);
    if (!gallery.open || closing || version !== requestVersion || index === activeIndex) return;

    if (!animate || !canAnimate) {
      stopMotion();
      setArtwork(index);
      return;
    }

    stopMotion();
    const oldUrl = artwork.src;
    const oldOpacity = getComputedStyle(artwork).opacity;
    const before = artwork.getBoundingClientRect();
    const controlBounds = controls.map((control) => control.getBoundingClientRect());
    setArtwork(index);
    swapping = true;

    const duration = reducedMotion.matches ? 100 : 205;
    const start = { opacity: 0 };
    if (!reducedMotion.matches) {
      const after = artwork.getBoundingClientRect();
      const scale = Math.min(before.width / after.width, before.height / after.height);
      start.transform = `scale(${scale})`;
      controls.forEach((control, number) => {
        const first = controlBounds[number];
        const last = control.getBoundingClientRect();
        const offset = `translate(${first.left - last.left}px, ${first.top - last.top}px)`;
        play(control, [{ transform: offset }, { transform: "none" }], duration);
      });
    }

    if (Number(oldOpacity)) {
      placeTransition(oldUrl, before);
      play(transitionImage, [{ opacity: oldOpacity }, { opacity: 0 }], duration);
    }
    completeMotion(play(artwork, [start, { opacity: 1, transform: "none" }], duration));
  }

  function closeGallery() {
    if (!gallery.open || closing) return;
    closing = true;
    requestVersion++;
    gallery.classList.remove("is-visible");
    const finish = () => gallery.close();
    if (!canAnimate) {
      finish();
      return;
    }

    const fadeDuration = reducedMotion.matches ? 100 : 170;
    if (swapping) {
      // Let the current crossfade settle underneath the exit fade without snapping to its final layout.
      animations.forEach((animation) => { animation.onfinish = null; });
      completeMotion(play(gallery, [{ opacity: 1 }, { opacity: 0 }], fadeDuration), finish);
      return;
    }

    const source = collection[activeIndex];
    const fit = artwork.getBoundingClientRect();
    const target = !reducedMotion.matches && source.naturalWidth && stackFrame(readStackPose(source), fit);
    const start = gallery.classList.contains("is-morphing")
      ? { transform: getComputedStyle(transitionImage).transform, clipPath: getComputedStyle(transitionImage).clipPath }
      : settledFrame;
    const panelOpacity = getComputedStyle(panel).opacity;
    const controlOpacities = controls.map((control) => getComputedStyle(control).opacity);
    stopMotion();
    if (!target) {
      completeMotion(play(panel, [{ opacity: panelOpacity }, { opacity: 0 }], fadeDuration), finish);
      return;
    }
    controls.forEach((control, index) => play(control, [{ opacity: controlOpacities[index] }, { opacity: 0 }], 100));
    morphArtwork(source, fit, [start, target], 190, finish);
  }

  document.querySelectorAll("[data-gallery-trigger]").forEach((trigger) => {
    const images = Array.from(trigger.querySelectorAll("[data-gallery-image]"));
    if (!images.length) return;
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-controls", gallery.id);
    trigger.addEventListener("click", (event) => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (!gallery.open && !closing) openGallery(trigger, images, event);
    });
  });

  artwork.addEventListener("load", syncImageState);
  artwork.addEventListener("error", syncImageState);
  closeButton.addEventListener("click", closeGallery);
  gallery.addEventListener("pointerdown", (event) => { pressedBackdrop = event.target === gallery; });
  gallery.addEventListener("click", (event) => {
    if (pressedBackdrop && event.target === gallery) closeGallery();
    pressedBackdrop = false;
  });

  gallery.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    selectArtwork(requestedIndex + (event.key === "ArrowRight" ? 1 : -1), false);
  });

  gallery.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (closing) gallery.close();
    else closeGallery();
  });

  gallery.addEventListener("close", () => {
    stopMotion();
    artwork.removeAttribute("src");
    transitionImage.removeAttribute("src");
    gallery.classList.remove("is-visible");
    gallery.removeAttribute("data-gallery-ready");
    imageLink.hidden = true;
    document.documentElement.classList.remove("is-gallery-open");
    opener?.focus({ preventScroll: true });
    opener = undefined;
    collection = [];
    thumbnails.replaceChildren();
    pressedBackdrop = false;
    closing = false;
  });

  function resetMotion() {
    if (!gallery.open) return;
    stopMotion();
    if (closing) gallery.close();
  }

  window.addEventListener("resize", resetMotion);
  reducedMotion.addEventListener("change", resetMotion);
})();
