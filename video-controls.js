(() => {
  const controllers = new WeakMap();

  // The homepage and Garden share the same overlay, seeking, and playback rules.
  window.createPreviewVideoController = (root = document, options = {}) => {
    if (controllers.has(root)) return controllers.get(root);

    const clips = Array.from(root.querySelectorAll(".preview-play-media"));
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hover = window.matchMedia("(hover: hover) and (pointer: fine)");
    const visibleRatio = options.visibleRatio ?? 0.25;
    const canPlay = options.canPlay || (() => true);
    const players = new Map();
    const cleanup = [];
    let revealedClip = null;
    let destroyed = false;

    function listen(target, name, callback, settings) {
      target.addEventListener(name, callback, settings);
      cleanup.push(() => target.removeEventListener(name, callback, settings));
    }

    function revealControls(clip) {
      if (revealedClip === clip) return;
      revealedClip?.classList.remove("is-controls-revealed");
      revealedClip = clip;
      revealedClip?.classList.add("is-controls-revealed");
    }

    function measureVisibility(player) {
      const rect = player.clip.getBoundingClientRect();
      const width = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
      const height = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
      player.visible = rect.width > 0 && rect.height > 0 && width * height / (rect.width * rect.height) >= visibleRatio;
      if (player.visible) player.video.preload = "metadata";
      else if (revealedClip === player.clip) revealControls(null);
    }

    function shouldPlay(player) {
      const wantsPlayback = player.manualPlayback ?? !reducedMotion.matches;
      return player.visible && !document.hidden && canPlay(player.clip) && wantsPlayback &&
        (!player.video.ended || player.video.loop || player.manualPlayback === true);
    }

    function syncPlayback(player) {
      const allowed = !destroyed && shouldPlay(player);
      player.video.autoplay = allowed;
      if (!allowed) {
        if (player.pending) player.cancelled = true;
        player.video.pause();
      } else if (player.video.paused && !player.pending && !player.blocked) {
        player.pending = true;
        player.cancelled = false;
        Promise.resolve(player.video.play()).then(() => {
          // Filtering or an image preview can change policy while play() settles.
          if (destroyed || !shouldPlay(player)) player.video.pause();
        }).catch(error => {
          // Policy pauses can reject an in-flight play() with AbortError.
          if (destroyed || player.cancelled || error?.name === "AbortError" || !shouldPlay(player)) return;
          player.blocked = true;
          revealControls(player.clip);
        }).finally(() => {
          player.pending = false;
          const retry = player.cancelled;
          player.cancelled = false;
          player.syncToggle();
          if (retry && !destroyed && shouldPlay(player) && player.video.paused) syncPlayback(player);
        });
      }
      player.syncToggle();
    }

    for (const clip of clips) {
      const video = clip.querySelector("video");
      const toggle = clip.querySelector("[data-play-toggle]");
      const seek = clip.querySelector("[data-play-seek]");
      if (!video || !toggle || !seek?.parentElement) continue;
      const seekBar = seek.parentElement;
      const labelledBy = video.getAttribute("aria-labelledby");
      const title = (labelledBy && document.getElementById(labelledBy)?.textContent.trim()) ||
        video.dataset.videoTitle || video.getAttribute("aria-label") || "video preview";
      const player = { clip, video, visible: false, manualPlayback: undefined, pending: false, cancelled: false, blocked: false };

      function syncToggle() {
        const playing = !video.paused && !video.ended;
        clip.classList.toggle("is-playing", playing);
        toggle.setAttribute("aria-label", `${playing ? "Pause" : "Play"} ${title}`);
      }
      player.syncToggle = syncToggle;

      function syncSeek() {
        const duration = video.duration;
        seek.disabled = !Number.isFinite(duration) || duration <= 0;
        if (seek.disabled) return;
        seek.max = duration;
        seek.value = video.currentTime;
        seekBar.style.setProperty("--play-progress", `${100 * video.currentTime / duration}%`);
        seek.setAttribute("aria-valuetext", `${Math.floor(video.currentTime)} of ${Math.floor(duration)} seconds`);
      }

      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      if (options.loop !== undefined) video.loop = options.loop;
      listen(toggle, "click", event => {
        if (event.pointerType === "touch" || (!hover.matches && event.detail > 0)) revealControls(clip);
        player.manualPlayback = video.paused || video.ended;
        player.blocked = false;
        if (player.manualPlayback && video.ended) video.currentTime = 0;
        measureVisibility(player);
        syncPlayback(player);
      });
      seek.setAttribute("aria-label", `Seek ${title}`);
      listen(seek, "input", () => {
        if (seek.disabled || !Number.isFinite(seek.valueAsNumber)) return;
        video.currentTime = Math.min(video.duration, Math.max(0, seek.valueAsNumber));
        syncSeek();
      });
      listen(video, "play", syncToggle);
      listen(video, "pause", syncToggle);
      listen(video, "ended", () => {
        if (!video.loop) player.manualPlayback = false;
        syncToggle();
      });
      ["loadedmetadata", "durationchange", "timeupdate", "seeked"].forEach(event => listen(video, event, syncSeek));

      syncToggle();
      syncSeek();
      video.controls = false;
      toggle.hidden = false;
      seekBar.hidden = false;
      players.set(clip, player);
    }

    const observer = typeof window.IntersectionObserver === "function" ? new window.IntersectionObserver(entries => {
      for (const entry of entries) {
        const player = players.get(entry.target);
        if (!player) continue;
        player.visible = entry.intersectionRatio >= visibleRatio;
        if (player.visible) player.video.preload = "metadata";
        else if (entry.target === revealedClip) revealControls(null);
        syncPlayback(player);
      }
    }, { threshold: visibleRatio }) : null;
    players.forEach(player => observer?.observe(player.clip));

    function syncPlayers() {
      players.forEach(player => {
        measureVisibility(player);
        syncPlayback(player);
      });
    }

    listen(document, "pointerdown", event => {
      if (revealedClip && !revealedClip.contains(event.target)) revealControls(null);
    });
    listen(document, "visibilitychange", syncPlayers);
    listen(window, "resize", syncPlayers, { passive: true });
    listen(window, "scroll", syncPlayers, { passive: true });
    listen(reducedMotion, "change", () => {
      if (options.resetManualOnMotionChange) players.forEach(player => { player.manualPlayback = undefined; });
      syncPlayers();
    });

    const controller = {
      sync: syncPlayers,
      destroy() {
        destroyed = true;
        observer?.disconnect();
        cleanup.forEach(remove => remove());
        players.forEach(player => player.video.pause());
        controllers.delete(root);
      },
    };
    controllers.set(root, controller);
    syncPlayers();
    return controller;
  };
})();
