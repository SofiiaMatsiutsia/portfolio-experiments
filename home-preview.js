window.createPreviewVideoController?.(document);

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

  window.createImageGallery?.({ gallery: document.querySelector("#visual-gallery") });
})();
