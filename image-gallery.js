/* Shared artwork gallery: the homepage and Garden use the same view and motion. */
window.createImageGallery = function ({
  gallery,
  triggers = document.querySelectorAll("[data-gallery-trigger]"),
  getImages = trigger => Array.from(trigger.querySelectorAll("[data-gallery-image]")),
  getTitle = trigger => trigger.dataset.galleryTitle || "",
  onOpen = () => {},
  onClose = () => {},
} = {}) {
  if (!gallery || typeof gallery.showModal !== "function") return;

  const panel = gallery.querySelector(".preview-gallery__panel");
  const title = gallery.querySelector("[data-gallery-title-output]");
  const closeButton = gallery.querySelector("[data-gallery-close]");
  const artwork = gallery.querySelector("[data-gallery-active]");
  const media = gallery.querySelector(".preview-gallery__media");
  const nextButton = gallery.querySelector("[data-gallery-next]");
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
  let outgoingImages = [];
  const hiddenSources = new Set();
  const frozenSources = new Map();
  let sourceReleaseMotions = [];
  let viewedSource;
  let pointerPosition;
  let closing = false;
  let swapping = false;
  let pressedBackdrop = false;

  function getUrl(image) {
    return image.dataset.fullSrc || image.currentSrc || image.src;
  }

  function stopMotion() {
    animations.forEach((animation) => animation.cancel());
    animations = [];
    swapping = false;
    transitionImage.hidden = true;
    gallery.classList.remove("is-morphing");
    outgoingImages.forEach(image => image.remove());
    outgoingImages = [];
    restoreSources();
  }

  function hideSource(source) {
    if (!source) return;
    hiddenSources.add(source);
    source.classList.add("is-viewed");
  }

  function restoreSources() {
    hiddenSources.forEach(source => {
      if (source === viewedSource) return;
      source.classList.remove("is-viewed");
      hiddenSources.delete(source);
    });
  }

  function viewSource(source) {
    viewedSource = source;
    hideSource(source);
    restoreSources();
  }

  function restoreSourceTransform(source, previous) {
    source.classList.remove("is-gallery-source-frozen");
    if (previous.value) source.style.setProperty("--gallery-stack-transform", previous.value, previous.priority);
    else source.style.removeProperty("--gallery-stack-transform");
  }

  function freezeSources() {
    const poses = collection.map(source => [source, getComputedStyle(source).transform]);
    sourceReleaseMotions.forEach(animation => animation.cancel());
    sourceReleaseMotions = [];
    poses.forEach(([source, transform]) => {
      frozenSources.set(source, {
        value: source.style.getPropertyValue("--gallery-stack-transform"),
        priority: source.style.getPropertyPriority("--gallery-stack-transform"),
      });
      source.style.setProperty("--gallery-stack-transform", transform);
      source.classList.add("is-gallery-source-frozen");
    });
  }

  function releaseSources() {
    frozenSources.forEach((previous, source) => {
      const from = getComputedStyle(source).transform;
      // Flush the actual destination with CSS transitions suppressed. Otherwise
      // removing the freeze starts a transition, so the active original briefly
      // reappears at the old pose after its returning copy has already landed.
      source.classList.add("is-gallery-source-releasing");
      restoreSourceTransform(source, previous);
      const to = getComputedStyle(source).transform;
      source.classList.remove("is-gallery-source-releasing");
      // The returning artwork already lands at its final pose. Only its visible
      // siblings need to settle from the pose held beneath the backdrop.
      if (source === viewedSource || from === to || reducedMotion.matches || !canAnimate) return;
      const animation = source.animate([{ transform: from }, { transform: to }], { duration: 160, easing });
      sourceReleaseMotions.push(animation);
      const forget = () => { sourceReleaseMotions = sourceReleaseMotions.filter(motion => motion !== animation); };
      animation.finished.then(forget, forget);
    });
    frozenSources.clear();
  }

  function captureVisibleImages() {
    const now = Date.now();
    return [artwork, transitionImage, ...outgoingImages].flatMap(image => {
      if (image.hidden) return [];
      const style = getComputedStyle(image);
      const opacity = Number(style.opacity);
      if (opacity < .01) return [];
      const fixed = image !== artwork;
      return [{
        url: image.src,
        bounds: fixed ? {
          left: parseFloat(image.style.left), top: parseFloat(image.style.top),
          width: parseFloat(image.style.width), height: parseFloat(image.style.height),
        } : image.getBoundingClientRect(),
        opacity,
        transform: fixed ? style.transform : "none",
        clipPath: fixed ? style.clipPath : "none",
        expiresAt: image.expiresAt || now + 205,
      }];
    });
  }

  function fadeVisibleImages(images, duration) {
    images.forEach(snapshot => {
      const remaining = Math.min(duration, snapshot.expiresAt - Date.now());
      if (remaining <= 0) return;
      hideSource(collection.find(source => getUrl(source) === snapshot.url));
      const image = document.createElement("img");
      image.className = "preview-gallery__transition";
      image.alt = "";
      image.setAttribute("aria-hidden", "true");
      image.src = snapshot.url;
      image.style.left = `${snapshot.bounds.left}px`;
      image.style.top = `${snapshot.bounds.top}px`;
      image.style.width = `${snapshot.bounds.width}px`;
      image.style.height = `${snapshot.bounds.height}px`;
      image.style.transform = snapshot.transform;
      image.style.clipPath = snapshot.clipPath;
      image.expiresAt = snapshot.expiresAt;
      gallery.append(image);
      outgoingImages.push(image);
      play(image, [{ opacity: snapshot.opacity }, { opacity: 0 }], remaining);
    });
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
    if (nextButton) nextButton.hidden = collection.length < 2 || failed;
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
    if (gallery.open) viewSource(source);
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
      const width = source.naturalWidth || Number(source.getAttribute("width"));
      const height = source.naturalHeight || Number(source.getAttribute("height"));
      const ratio = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? width / height : 1;
      button.style.setProperty("--thumbnail-ratio", String(ratio));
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

  function readReturnPose(source) {
    const previous = frozenSources.get(source);
    if (!previous) return readStackPose(source);
    const transform = source.style.getPropertyValue("--gallery-stack-transform");
    restoreSourceTransform(source, previous);
    const pose = readStackPose(source);
    source.style.setProperty("--gallery-stack-transform", transform);
    source.classList.add("is-gallery-source-frozen");
    return pose;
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
    gallery.dataset.input = event.detail === 0 ? "keyboard" : "pointer";
    title.textContent = getTitle(trigger);
    title.lang = trigger.querySelector("[lang]")?.lang || "en";
    buildThumbnails();
    setArtwork(index);
    trigger.focus({ preventScroll: true });
    // Capture the visible pose before the modal dismisses the stack's hover and focus styles.
    const pose = canAnimate && !reducedMotion.matches && source.naturalWidth && readStackPose(source);
    freezeSources();
    viewSource(source);
    onOpen();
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
    // Decode the requested photo, but never queue input behind a running animation.
    await thumbnail.decode?.().catch(() => {});
    if (!gallery.open || closing || version !== requestVersion || index === activeIndex) return;

    if (!animate || !canAnimate) {
      stopMotion();
      setArtwork(index);
      return;
    }

    const visibleImages = captureVisibleImages();
    const controlOpacities = controls.map(control => getComputedStyle(control).opacity);
    stopMotion();
    setArtwork(index);
    swapping = true;

    const duration = reducedMotion.matches ? 100 : 205;
    // The controls keep their own fixed layout. Only recover their opacity if
    // switching interrupted their opening fade; image ratios never move them.
    controls.forEach((control, number) => {
      if (Number(controlOpacities[number]) < 1) {
        play(control, [{ opacity: controlOpacities[number] }, { opacity: 1 }], duration);
      }
    });

    fadeVisibleImages(visibleImages, duration);
    // Keep the new artwork opaque beneath the outgoing layers. Fading both
    // sides exposes the backdrop halfway through even when their bounds match.
    completeMotion(play(artwork, [{ opacity: 1 }, { opacity: 1 }], duration));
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
    const bounds = opener.getBoundingClientRect();
    const pointerReturns = pointerPosition && window.matchMedia("(hover: hover) and (pointer: fine)").matches
      && pointerPosition.x >= bounds.left && pointerPosition.x <= bounds.right
      && pointerPosition.y >= bounds.top && pointerPosition.y <= bounds.bottom;
    // Match the pose that will be visible once focus/hover returns, before measuring it.
    if (!reducedMotion.matches && (gallery.dataset.input === "keyboard" || pointerReturns)) {
      opener.classList.add("is-gallery-returning");
    }
    if (!reducedMotion.matches && gallery.dataset.input === "pointer" && pointerReturns) {
      opener.classList.add("is-gallery-pointer-returning");
    }
    const target = !reducedMotion.matches && source.naturalWidth && stackFrame(readReturnPose(source), fit);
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

  Array.from(triggers).forEach((trigger) => {
    const images = Array.from(getImages(trigger));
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
  nextButton?.addEventListener("click", event => {
    if (collection.length < 2 || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    return selectArtwork(requestedIndex + 1, event.detail > 0);
  });
  closeButton.addEventListener("click", closeGallery);
  const isBackdropTarget = target => target === gallery || target === media;
  gallery.addEventListener("pointerdown", (event) => {
    gallery.dataset.input = "pointer";
    pointerPosition = { x: event.clientX, y: event.clientY };
    pressedBackdrop = isBackdropTarget(event.target);
  });
  gallery.addEventListener("click", (event) => {
    if (pressedBackdrop && isBackdropTarget(event.target)) closeGallery();
    pressedBackdrop = false;
  });

  gallery.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (!["Shift", "Control", "Alt", "Meta"].includes(event.key)) gallery.dataset.input = "keyboard";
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
    delete gallery.dataset.input;
    imageLink.hidden = true;
    if (nextButton) nextButton.hidden = true;
    document.documentElement.classList.remove("is-gallery-open");
    opener?.focus({ preventScroll: true });
    opener?.classList.remove("is-gallery-returning", "is-gallery-pointer-returning");
    releaseSources();
    viewSource();
    opener = undefined;
    collection = [];
    thumbnails.replaceChildren();
    pressedBackdrop = false;
    pointerPosition = undefined;
    closing = false;
    onClose();
  });

  function resetMotion() {
    sourceReleaseMotions.forEach(animation => animation.cancel());
    sourceReleaseMotions = [];
    if (!gallery.open) return;
    stopMotion();
    if (closing) gallery.close();
  }

  window.addEventListener("resize", resetMotion);
  reducedMotion.addEventListener("change", resetMotion);
};
