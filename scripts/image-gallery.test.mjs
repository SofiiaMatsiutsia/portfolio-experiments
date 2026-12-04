import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../image-gallery.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function events(object = {}) {
  const listeners = new Map();
  return Object.assign(object, {
    addEventListener(name, handler) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(handler);
    },
    emit(name, event = {}) {
      const detail = { target: this, detail: 1, button: 0, preventDefault() { this.defaultPrevented = true; }, ...event };
      return Promise.all((listeners.get(name) || []).map(handler => handler(detail)));
    },
  });
}

function harness({ reduced = false, animate = true, customAdapter = false, hover = true, imageCount = 3 } = {}) {
  const motions = [];
  const focusHistory = [];
  let now = 1000;
  let focused;
  let opens = 0;
  let closes = 0;
  const classes = () => {
    const names = new Set();
    return { add(...values) { values.forEach(name => names.add(name)); }, remove(...values) { values.forEach(name => names.delete(name)); }, contains(name) { return names.has(name); } };
  };
  function element(tag = 'div') {
    const attributes = new Map();
    const node = events({
      tagName: tag.toUpperCase(), dataset: {}, children: [], classList: classes(), hidden: false,
      style: {
        priorities: {},
        setProperty(name, value, priority = '') { this[name] = String(value); this.priorities[name] = priority; },
        getPropertyValue(name) { return this[name] || ''; },
        getPropertyPriority(name) { return this.priorities[name] || ''; },
        removeProperty(name) { delete this[name]; delete this.priorities[name]; },
      },
      bounds: { left: 200, top: 100, width: 300, height: 450, right: 500, bottom: 550 },
      setAttribute(name, value) { attributes.set(name, String(value)); },
      getAttribute(name) { return attributes.get(name) ?? null; },
      hasAttribute(name) { return attributes.has(name); },
      removeAttribute(name) { attributes.delete(name); },
      toggleAttribute(name, active) { if (active) attributes.set(name, ''); else attributes.delete(name); },
      append(...children) { children.forEach(child => { child.remove(); child.parentElement = this; this.children.push(child); }); },
      replaceChildren(...children) { this.children.forEach(child => { child.parentElement = null; }); this.children = []; this.append(...children); },
      remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this); this.parentElement = null; },
      getBoundingClientRect() { return this.measure?.() || this.bounds; },
      focus() { focused = this; focusHistory.push({ node: this, returning: this.classList.contains('is-gallery-returning') }); },
      closest() { return null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      decode() { return Promise.resolve(); },
      animate(keyframes, options) {
        let resolve;
        const motion = { target: this, keyframes, options, playState: 'running', onfinish: null,
          finished: new Promise(done => { resolve = done; }),
          cancel() { this.playState = 'idle'; resolve(); },
          finish() { if (this.playState !== 'running') return; this.playState = 'finished'; resolve(); this.onfinish?.(); },
        };
        motions.push(motion);
        return motion;
      },
    });
    Object.defineProperty(node, 'firstElementChild', { get() { return this.children[0] ?? null; } });
    Object.defineProperty(node, 'src', { get() { return attributes.get('src') || ''; }, set(value) { attributes.set('src', value); } });
    Object.defineProperty(node, 'currentSrc', { get() { return this.src; } });
    if (tag === 'img') {
      node.complete = true;
      node.naturalWidth = 768;
      node.naturalHeight = 1024;
      node.setAttribute('width', 768);
      node.setAttribute('height', 1024);
    }
    return node;
  }

  const gallery = element('dialog');
  gallery.id = 'test-gallery';
  gallery.open = false;
  gallery.showModal = function () { this.open = true; };
  gallery.close = function () { this.open = false; void this.emit('close'); };
  const panel = element(), title = element('h2'), close = element('button'), artwork = element('img');
  const media = element(), frame = element();
  const transition = element('img'), thumbnails = element(), status = element('p'), imageLink = element('a'), next = element('button');
  imageLink.hidden = true;
  next.hidden = true;
  transition.hidden = true;
  if (!animate) panel.animate = undefined;
  const parts = new Map([
    ['.preview-gallery__panel', panel], ['[data-gallery-title-output]', title], ['[data-gallery-close]', close],
    ['.preview-gallery__media', media], ['.preview-gallery__frame', frame],
    ['[data-gallery-active]', artwork], ['.preview-gallery__transition', transition],
    ['[data-gallery-thumbnails]', thumbnails], ['[data-gallery-status]', status], ['[data-gallery-image-link]', imageLink],
    ['[data-gallery-next]', next],
  ]);
  gallery.querySelector = selector => parts.get(selector) ?? null;
  const triggers = ['Silver studies', 'Forest studies'].map((name, group) => {
    const trigger = element('a');
    trigger.dataset.galleryTitle = name;
    trigger.images = Array.from({ length: imageCount }, (_, index) => {
      const image = element('img');
      image.src = `https://example.test/${group}-${index}.png`;
      image.alt = `${name}, image ${index + 1}`;
      image.bounds = { left: 30 + index * 40, top: 80, width: 120, height: 120, right: 150 + index * 40, bottom: 200 };
      return image;
    });
    trigger.querySelectorAll = selector => selector === '[data-gallery-image]' ? trigger.images : [];
    return trigger;
  });
  const root = element('html');
  const preference = events({ matches: reduced });
  const document = {
    documentElement: root,
    createElement: element,
    querySelectorAll: selector => selector === '[data-gallery-trigger]' ? triggers : [],
  };
  const window = events({ innerHeight: 900, matchMedia: query => query.includes('reduced-motion') ? preference : { matches: hover } });
  const getComputedStyle = node => ({
    opacity: node === artwork && gallery.classList.contains('is-morphing') ? '0' : '1',
    transform: node.style.transform || 'none', objectPosition: '50% 50%', borderTopLeftRadius: '12px',
    width: `${node.bounds.width}px`, height: `${node.bounds.height}px`, overflowX: 'visible',
    clipPath: node.style.clipPath || 'inset(0px 0px 0px 0px round 4px)',
    ...node.computed, ...node.computedStyle?.(),
    ...(node.classList.contains('is-gallery-source-frozen') ? { transform: node.style['--gallery-stack-transform'] } : {}),
  });
  class DOMMatrixReadOnly {
    constructor(transform = '') {
      const values = transform.match(/^matrix\(([^)]+)\)$/)?.[1].split(',').map(Number);
      this.a = values?.[0] ?? 1;
      this.b = values?.[1] ?? 0;
    }
  }
  class Clock extends Date { static now() { return now; } }
  vm.runInNewContext(source, { window, document, getComputedStyle, DOMMatrixReadOnly, Date: Clock, console });
  const options = { gallery, onOpen() { opens++; }, onClose() { closes++; } };
  if (customAdapter) Object.assign(options, { triggers, getImages: trigger => trigger.images, getTitle: trigger => `Garden: ${trigger.dataset.galleryTitle}` });
  window.createImageGallery(options);
  return { gallery, panel, title, close, media, frame, artwork, transition, thumbnails, status, imageLink, next, triggers, root, preference, window, motions, focusHistory,
    get focused() { return focused; }, get opens() { return opens; }, get closes() { return closes; },
    get outgoing() { return gallery.children.filter(child => child.className === 'preview-gallery__transition'); },
    advanceTime(milliseconds) { now += milliseconds; },
    finishMotion() { motions.findLast(motion => motion.playState === 'running')?.finish(); },
    clickImage(group = 0, index = 0) { return triggers[group].emit('click', { target: triggers[group].images[index] }); },
    clickCaption(group = 0) { return triggers[group].emit('click', { target: element('span') }); },
  };
}

test('opens only the clicked card collection and selects the clicked photo', async () => {
  const h = harness();
  await h.clickImage(1, 2);
  assert.equal(h.gallery.open, true);
  assert.equal(h.title.textContent, 'Forest studies');
  assert.equal(h.artwork.src, h.triggers[1].images[2].src);
  assert.equal(h.thumbnails.children.length, 3);
  assert.equal(h.thumbnails.children[2].getAttribute('aria-current'), 'true');
  assert.equal(h.status.textContent, 'Image 3 of 3');
  assert.equal(h.focused, h.close);
  assert.equal(h.triggers[1].getAttribute('aria-controls'), 'test-gallery');
  assert.ok(h.motions.some(motion => motion.target === h.transition && motion.keyframes.some(frame => frame.transform?.includes('scale('))));
});

test('caption opens the middle photo and Garden adapters supply their own collection and title', async () => {
  const h = harness({ customAdapter: true });
  await h.clickCaption();
  assert.equal(h.title.textContent, 'Garden: Silver studies');
  assert.equal(h.artwork.src, h.triggers[0].images[1].src);
  assert.equal(h.thumbnails.children.length, 3);
});

test('gallery opening records pointer or keyboard input without changing initial close focus', async () => {
  for (const [detail, expectedInput] of [[1, 'pointer'], [0, 'keyboard'], [undefined, 'pointer']]) {
    const h = harness({ animate: false });
    await h.triggers[0].emit('click', { detail, target: h.triggers[0].images[1] });
    assert.equal(h.gallery.dataset.input, expectedInput, `click detail ${detail} selects the right input mode`);
    assert.equal(h.focused, h.close);
    assert.equal(h.thumbnails.children[1].getAttribute('aria-current'), 'true');
    assert.equal(h.artwork.src, h.triggers[0].images[1].src);
  }
});

test('Tab and arrow navigation show keyboard focus while pointer input restores pointer mode', async () => {
  const h = harness({ animate: false });
  await h.clickImage();
  assert.equal(h.gallery.dataset.input, 'pointer');
  await h.gallery.emit('keydown', { key: 'Tab' });
  assert.equal(h.gallery.dataset.input, 'keyboard', 'Tab records keyboard input before the arrow-only return');
  assert.equal(h.artwork.src, h.triggers[0].images[0].src, 'Tab does not select another image');

  await h.gallery.emit('pointerdown', { target: h.panel });
  assert.equal(h.gallery.dataset.input, 'pointer');
  assert.equal(h.gallery.open, true, 'pointer input inside the panel keeps the dialog open');
  await h.gallery.emit('keydown', { key: 'Tab', shiftKey: true });
  assert.equal(h.gallery.dataset.input, 'keyboard', 'backward tabbing also records keyboard input');

  await h.gallery.emit('pointerdown', { target: h.panel });
  await h.gallery.emit('keydown', { key: 'ArrowRight' }); await tick();
  assert.equal(h.gallery.dataset.input, 'keyboard');
  assert.equal(h.artwork.src, h.triggers[0].images[1].src);
  assert.equal(h.thumbnails.children[0].hasAttribute('aria-current'), false);
  assert.equal(h.thumbnails.children[1].getAttribute('aria-current'), 'true');
  assert.equal(h.focused, h.close, 'image selection preserves the existing focused control');

  await h.gallery.emit('pointerdown', { target: h.thumbnails.children[2] });
  await h.thumbnails.children[2].emit('click');
  assert.equal(h.gallery.dataset.input, 'pointer');
  assert.equal(h.thumbnails.children[1].hasAttribute('aria-current'), false);
  assert.equal(h.thumbnails.children[2].getAttribute('aria-current'), 'true');
  await h.close.emit('click');
  assert.equal(Object.hasOwn(h.gallery.dataset, 'input'), false, 'closing removes the prior input mode');
  assert.equal(h.focused, h.triggers[0], 'closing restores focus to the original opener');
});

test('thumbnail sizing uses each source aspect ratio with an attribute fallback before loading', async () => {
  const h = harness({ animate: false });
  const [landscape, unloaded] = h.triggers[0].images;
  landscape.naturalWidth = 1600;
  landscape.naturalHeight = 900;
  landscape.setAttribute('width', 600);
  landscape.setAttribute('height', 1200);
  unloaded.naturalWidth = 0;
  unloaded.naturalHeight = 0;
  unloaded.setAttribute('width', 300);
  unloaded.setAttribute('height', 400);
  await h.clickImage();
  assert.equal(Number(h.thumbnails.children[0].style['--thumbnail-ratio']), 1600 / 900,
    'natural dimensions take precedence over authored dimensions');
  assert.equal(Number(h.thumbnails.children[1].style['--thumbnail-ratio']), 300 / 400,
    'authored dimensions preserve the ratio while an image is unloaded');
});

test('thumbnail selection updates the photo and arrow keys wrap immediately within its collection', async () => {
  const h = harness();
  await h.clickImage(); h.finishMotion();
  await h.thumbnails.children[2].emit('click');
  assert.equal(h.artwork.src, h.triggers[0].images[2].src);
  h.finishMotion();
  const beforeKeys = h.motions.length;
  await h.gallery.emit('keydown', { key: 'ArrowRight' }); await tick();
  assert.equal(h.artwork.src, h.triggers[0].images[0].src);
  await h.gallery.emit('keydown', { key: 'ArrowLeft' }); await tick();
  assert.equal(h.artwork.src, h.triggers[0].images[2].src);
  assert.equal(h.motions.length, beforeKeys, 'keyboard navigation does not wait for or create animation');
  assert.equal(h.status.textContent, 'Image 3 of 3');
});

test('activating the enlarged-image control advances, wraps, and keeps its collection and focus', async () => {
  for (const options of [{}, { reduced: true }, { animate: false }]) {
    const h = harness(options);
    await h.clickImage(1, 2); h.finishMotion();
    assert.equal(h.next.hidden, false);
    h.next.focus();
    await h.next.emit('click');
    assert.equal(h.artwork.src, h.triggers[1].images[0].src);
    assert.equal(h.gallery.open, true);
    assert.equal(h.focused, h.next);
    h.finishMotion();
    const beforeKeyboard = h.motions.length;
    await h.next.emit('click', { detail: 0 });
    assert.equal(h.artwork.src, h.triggers[1].images[1].src);
    assert.equal(h.motions.length, beforeKeyboard, 'native keyboard activation advances without motion');
    await h.close.emit('click'); h.finishMotion();
    assert.equal(h.next.hidden, true);
  }
});

test('single-image galleries expose no next action and modified image clicks do not advance', async () => {
  const single = harness({ imageCount: 1, animate: false });
  await single.clickImage();
  assert.equal(single.next.hidden, true);
  await single.next.emit('click');
  assert.equal(single.artwork.src, single.triggers[0].images[0].src);
  assert.equal(single.gallery.open, true);

  const h = harness({ animate: false });
  await h.clickImage();
  for (const modifier of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }]) {
    await h.next.emit('click', modifier);
    assert.equal(h.artwork.src, h.triggers[0].images[0].src);
  }
});

test('image switching keeps the incoming image opaque beneath fading outgoing copies', async () => {
  const h = harness();
  await h.clickImage(); h.finishMotion();
  h.triggers[0].images[1].naturalWidth = 1600;
  h.triggers[0].images[1].naturalHeight = 900;
  await h.next.emit('click');
  const incoming = h.motions.findLast(motion => motion.target === h.artwork);
  assert.ok(incoming.keyframes.every(frame => frame.opacity === 1 && frame.transform === undefined));
  const outgoing = h.motions.findLast(motion => motion.target === h.outgoing[0]);
  assert.equal(outgoing.keyframes[0].opacity, 1);
  assert.equal(outgoing.keyframes.at(-1).opacity, 0);
  assert.equal(Number(h.panel.style['--gallery-ratio']), 1600 / 900);
});

test('mixed-ratio image switching never animates the title, close control or thumbnail positions', async () => {
  const h = harness();
  await h.clickImage(); h.finishMotion();
  const controls = [h.title, h.close, h.thumbnails];
  const beforeSwitch = h.motions.length;
  h.triggers[0].images[1].naturalWidth = 1600;
  h.triggers[0].images[1].naturalHeight = 900;
  await h.next.emit('click');
  h.finishMotion();
  h.triggers[0].images[2].naturalWidth = 600;
  h.triggers[0].images[2].naturalHeight = 1200;
  await h.next.emit('click');
  const controlMotions = h.motions.slice(beforeSwitch).filter(motion => controls.includes(motion.target));
  assert.ok(controlMotions.every(motion => motion.keyframes.every(frame => frame.transform === undefined)),
    'changing artwork proportions cannot move any gallery control');
  assert.equal(h.title.textContent, 'Silver studies');
  assert.equal(h.gallery.open, true);
});

test('blank media-stage and dialog clicks close only when the pointer also starts on a blank target', async () => {
  for (const [start, end] of [['gallery', 'gallery'], ['media', 'media'], ['gallery', 'media'], ['media', 'gallery']]) {
    const h = harness({ animate: false });
    await h.clickImage();
    await h.gallery.emit('pointerdown', { target: h[start] });
    await h.gallery.emit('click', { target: h[end] });
    assert.equal(h.gallery.open, false, `${start} to ${end} dismisses the gallery`);
    assert.equal(h.closes, 1);
    assert.equal(h.focused, h.triggers[0]);
  }

  for (const [start, end] of [
    ['frame', 'frame'], ['artwork', 'artwork'], ['next', 'next'], ['imageLink', 'imageLink'],
    ['media', 'frame'], ['gallery', 'next'], ['frame', 'media'], ['next', 'gallery'],
  ]) {
    const h = harness({ animate: false });
    await h.clickImage();
    await h.gallery.emit('pointerdown', { target: h[start] });
    await h.gallery.emit('click', { target: h[end] });
    assert.equal(h.gallery.open, true, `${start} to ${end} preserves the gallery`);
    assert.equal(h.closes, 0);
  }
});

test('rapid enlarged-image activations follow the latest requested image while decoding', async () => {
  const h = harness();
  await h.clickImage(); h.finishMotion();
  let releaseDecode;
  h.thumbnails.children[1].firstElementChild.decode = () => new Promise(resolve => { releaseDecode = resolve; });
  const first = h.next.emit('click');
  await h.next.emit('click');
  releaseDecode(); await first;
  assert.equal(h.artwork.src, h.triggers[0].images[2].src);
  await h.next.emit('click');
  assert.equal(h.artwork.src, h.triggers[0].images[0].src);
});

test('source poses stay frozen through navigation and temporary return measurements', async () => {
  const h = harness();
  const [active, sibling] = h.triggers[0].images;
  active.computed = { transform: 'matrix(1, 0, 0, 1, -40, -20)' };
  sibling.computed = { transform: 'matrix(1, 0, 0, 1, 40, -20)' };
  sibling.style.setProperty('--gallery-stack-transform', 'translateX(2px)', 'important');
  await h.clickImage(); h.finishMotion();
  assert.ok(h.triggers[0].images.every(image => image.classList.contains('is-gallery-source-frozen')));
  active.computed = { transform: 'none' };
  sibling.computed = { transform: 'none' };
  await h.gallery.emit('keydown', { key: 'Escape' });
  await h.gallery.emit('cancel');
  const returning = h.motions.findLast(motion => motion.target === h.transition);
  assert.match(returning.keyframes.at(-1).transform, /rotate\(0deg\)/);
  assert.equal(active.style['--gallery-stack-transform'], 'matrix(1, 0, 0, 1, -40, -20)',
    'measuring the resting destination restores the frozen pose before painting');
  h.finishMotion();
  assert.ok(h.triggers[0].images.every(image => !image.classList.contains('is-gallery-source-frozen')));
  assert.equal(active.style.getPropertyValue('--gallery-stack-transform'), '');
  assert.equal(sibling.style.getPropertyValue('--gallery-stack-transform'), 'translateX(2px)');
  assert.equal(sibling.style.getPropertyPriority('--gallery-stack-transform'), 'important');
  const settling = h.motions.findLast(motion => motion.target === sibling);
  assert.equal(settling.keyframes[0].transform, 'matrix(1, 0, 0, 1, 40, -20)');
  assert.equal(settling.keyframes.at(-1).transform, 'none');
  assert.equal(h.motions.some(motion => motion.target === active), false,
    'the active original is shown at the return destination without restarting its motion');
  settling.finish();
});

test('releasing frozen sources settles the destination before restoring the active original', async () => {
  const h = harness();
  const [active, sibling] = h.triggers[0].images;
  const expanded = 'matrix(.9396926207859084, .3420201433256687, -.3420201433256687, .9396926207859084, -40, -20)';
  for (const image of [active, sibling]) image.computed = { transform: expanded };
  await h.clickImage(); h.finishMotion();
  let activeSettledWhileHidden = false;
  for (const image of [active, sibling]) {
    let settled = false;
    image.computed = {};
    image.computedStyle = () => {
      if (!h.gallery.open && image.classList.contains('is-gallery-source-releasing')) {
        settled = true;
        if (image === active) activeSettledWhileHidden = image.classList.contains('is-viewed');
        return { transform: 'none' };
      }
      return { transform: h.gallery.open || settled ? 'none' : expanded };
    };
  }
  await h.gallery.emit('keydown', { key: 'Escape' });
  await h.gallery.emit('cancel');
  h.finishMotion();
  assert.equal(activeSettledWhileHidden, true, 'the active source reaches its final CSS pose before becoming visible');
  assert.equal(active.computedStyle().transform, 'none', 'the restored original remains at the settled destination');
  const settling = h.motions.findLast(motion => motion.target === sibling);
  assert.equal(settling.keyframes[0].transform, expanded);
  assert.equal(settling.keyframes.at(-1).transform, 'none', 'siblings settle toward the final CSS destination, not a transition start');
  assert.ok([active, sibling].every(image => !image.classList.contains('is-gallery-source-releasing')));
  settling.finish();
});

test('close unlocks the page, clears the modal and restores focus and page hooks', async () => {
  const h = harness();
  await h.clickImage(); h.finishMotion();
  assert.equal(h.opens, 1);
  assert.equal(h.root.classList.contains('is-gallery-open'), true);
  await h.close.emit('click'); h.finishMotion();
  assert.equal(h.gallery.open, false);
  assert.equal(h.closes, 1);
  assert.equal(h.root.classList.contains('is-gallery-open'), false);
  assert.equal(h.focused, h.triggers[0]);
  assert.equal(h.artwork.hasAttribute('src'), false);
  assert.equal(h.thumbnails.children.length, 0);
  await h.clickImage(1, 1);
  assert.equal(h.gallery.open, true);
  assert.equal(h.opens, 2);
  assert.equal(h.artwork.src, h.triggers[1].images[1].src);
});

test('reduced motion uses fades without traveling or scaling the artwork', async () => {
  const h = harness({ reduced: true });
  await h.clickImage(); h.finishMotion();
  await h.thumbnails.children[1].emit('click'); h.finishMotion();
  await h.close.emit('click'); h.finishMotion();
  assert.equal(h.gallery.open, false);
  assert.ok(h.motions.length > 0);
  for (const motion of h.motions) for (const frame of motion.keyframes) {
    assert.ok(frame.transform === undefined || frame.transform === 'none', 'reduced variant never travels, rotates, or scales');
    assert.equal(frame.clipPath, undefined, 'reduced variant never morphs a crop');
  }
});

test('closing during the opening morph cleans up and allows another card to open', async () => {
  const h = harness();
  await h.clickImage(0, 2);
  assert.equal(h.gallery.classList.contains('is-morphing'), true);
  await h.close.emit('click'); h.finishMotion();
  assert.equal(h.gallery.open, false);
  assert.equal(h.gallery.classList.contains('is-morphing'), false);
  assert.ok(h.motions.every(motion => motion.playState !== 'running'));
  assert.ok(h.triggers[0].images.every(image => !image.classList.contains('is-viewed')),
    'closing during opening restores the hidden original');
  await h.clickCaption(1);
  assert.equal(h.title.textContent, 'Forest studies');
  assert.equal(h.artwork.src, h.triggers[1].images[1].src);
});

test('the latest requested thumbnail wins while decoding and Escape closes during a swap', async () => {
  const h = harness();
  await h.clickImage(); h.finishMotion();
  let releaseDecode;
  h.thumbnails.children[1].firstElementChild.decode = () => new Promise(resolve => { releaseDecode = resolve; });
  const first = h.thumbnails.children[1].emit('click');
  await h.thumbnails.children[2].emit('click');
  releaseDecode(); await first;
  assert.equal(h.artwork.src, h.triggers[0].images[2].src);
  await h.gallery.emit('cancel'); h.finishMotion();
  assert.equal(h.gallery.open, false);
  assert.equal(h.closes, 1);
  assert.equal(h.outgoing.length, 0);
  assert.ok(h.triggers[0].images.every(image => !image.classList.contains('is-viewed')),
    'closing during a swap restores active and outgoing originals');
});

test('missing animation support still opens, navigates and closes through the backdrop', async () => {
  const h = harness({ animate: false });
  await h.clickCaption();
  await h.thumbnails.children[2].emit('click');
  assert.equal(h.artwork.src, h.triggers[0].images[2].src);
  assert.equal(h.motions.length, 0);
  await h.gallery.emit('pointerdown'); await h.gallery.emit('click');
  assert.equal(h.gallery.open, false);
  assert.equal(h.root.classList.contains('is-gallery-open'), false);
  assert.equal(h.focused, h.triggers[0]);
});

test('failed image loading exposes its original file link', async () => {
  const h = harness();
  await h.clickImage(0, 1); h.finishMotion();
  assert.equal(h.imageLink.hidden, true);
  h.artwork.naturalWidth = 0;
  await h.artwork.emit('error');
  assert.equal(h.imageLink.hidden, false);
  assert.equal(h.imageLink.href, h.triggers[0].images[1].src);
  assert.equal(h.gallery.hasAttribute('data-gallery-ready'), false);
  assert.equal(h.next.hidden, true, 'a failed image exposes its file link without an overlapping next action');
});

test('originals stay hidden while their gallery copies are visible and restore when those copies settle', async () => {
  for (const options of [{}, { reduced: true }, { animate: false }]) {
    const h = harness(options);
    const images = h.triggers[0].images;
    await h.clickImage();
    assert.equal(images[0].classList.contains('is-viewed'), true, 'opening hides the original beneath the moving copy');
    h.finishMotion();
    assert.equal(images[0].classList.contains('is-viewed'), true, 'the original stays hidden while its gallery photo is visible');
    await h.thumbnails.children[2].emit('click');
    assert.equal(images[0].classList.contains('is-viewed'), options.animate !== false,
      'the previous original stays hidden while its outgoing copy fades');
    assert.equal(images[2].classList.contains('is-viewed'), true);
    h.finishMotion();
    assert.equal(images[0].classList.contains('is-viewed'), false, 'the old source returns once its moving copy is gone');
    assert.equal(images[2].classList.contains('is-viewed'), true, 'the active source remains hidden after the fade');
    await h.close.emit('click');
    h.finishMotion();
    assert.ok(images.every(image => !image.classList.contains('is-viewed')), 'closing restores every original');
    assert.equal(h.outgoing.length, 0);
  }
});

test('a pointer thumbnail interrupts opening immediately while preserving the visible morph image', async () => {
  const h = harness();
  await h.clickImage();
  const opening = h.motions.findLast(motion => motion.target === h.transition);
  h.transition.computed = {
    opacity: '.8', transform: 'matrix(.7, .1, -.1, .7, -120, -40)',
    clipPath: 'inset(12px 18px 12px 18px round 8px)',
  };
  h.title.computed = { opacity: '.3' };
  await h.thumbnails.children[2].emit('click');
  assert.equal(opening.playState, 'idle', 'the unfinished opening animation is replaced');
  assert.equal(h.artwork.src, h.triggers[0].images[2].src, 'selection does not await opening completion');
  assert.equal(h.outgoing.length, 1, 'the hidden full-size artwork is not duplicated as another outgoing layer');
  const outgoing = h.outgoing[0];
  assert.equal(outgoing.src, h.triggers[0].images[0].src);
  assert.equal(outgoing.style.transform, h.transition.computed.transform);
  assert.equal(outgoing.style.clipPath, h.transition.computed.clipPath);
  assert.equal(h.motions.findLast(motion => motion.target === outgoing).keyframes[0].opacity, .8);
  assert.equal(h.motions.findLast(motion => motion.target === h.title).keyframes[0].opacity, '.3',
    'partially revealed controls do not jump to full opacity');
  assert.ok(h.motions.filter(motion => [h.title, h.close, h.thumbnails].includes(motion.target))
    .every(motion => motion.keyframes.every(frame => frame.transform === undefined)),
    'recovering partially revealed controls never translates them');
  assert.equal(h.triggers[0].images[0].classList.contains('is-viewed'), true,
    'interrupting opening does not expose the original underneath its fading morph');
  assert.equal(h.triggers[0].images[2].classList.contains('is-viewed'), true);
  h.finishMotion();
  assert.equal(h.outgoing.length, 0);
  assert.equal(h.triggers[0].images[0].classList.contains('is-viewed'), false);
  assert.equal(h.triggers[0].images[2].classList.contains('is-viewed'), true);
});

test('rapid pointer selections preserve both crossfade layers without extending an old layer lifetime', async () => {
  const h = harness();
  await h.clickImage(); h.finishMotion();
  await h.thumbnails.children[1].emit('click');
  const firstIncoming = h.motions.findLast(motion => motion.target === h.artwork);
  const firstOutgoing = h.outgoing[0];
  firstOutgoing.computed = { opacity: '.65' };
  h.artwork.computed = { opacity: '1' };
  h.artwork.bounds = { left: 210, top: 115, width: 280, height: 420, right: 490, bottom: 535 };
  h.advanceTime(60);
  await h.thumbnails.children[2].emit('click');
  assert.equal(firstIncoming.playState, 'idle', 'the next request replaces the current crossfade');
  assert.equal(h.artwork.src, h.triggers[0].images[2].src);
  assert.equal(h.outgoing.length, 2, 'both partly visible photos survive the interruption');
  assert.equal(firstOutgoing.parentElement, null, 'old temporary nodes are replaced, not accumulated');
  const oldPhoto = h.outgoing.find(image => image.src === h.triggers[0].images[0].src);
  const middlePhoto = h.outgoing.find(image => image.src === h.triggers[0].images[1].src);
  const oldFade = h.motions.findLast(motion => motion.target === oldPhoto);
  const middleFade = h.motions.findLast(motion => motion.target === middlePhoto);
  assert.equal(oldFade.keyframes[0].opacity, .65);
  assert.equal(middleFade.keyframes[0].opacity, 1, 'the opaque underlay is preserved as the next outgoing layer');
  assert.equal(oldFade.options.duration, 145, 'an older photo retains its original fade deadline');
  assert.equal(middleFade.options.duration, 205);
  assert.equal(middlePhoto.style.left, '210px');
  assert.equal(middlePhoto.style.width, '280px', 'the outgoing photo retains its current visible geometry');
  assert.ok(h.triggers[0].images.every(image => image.classList.contains('is-viewed')),
    'each partially visible gallery layer keeps its matching original hidden');
  h.finishMotion();
  assert.equal(h.outgoing.length, 0);
  assert.equal(h.triggers[0].images[0].classList.contains('is-viewed'), false);
  assert.equal(h.triggers[0].images[1].classList.contains('is-viewed'), false);
  assert.equal(h.triggers[0].images[2].classList.contains('is-viewed'), true);
  assert.ok(h.motions.every(motion => motion.playState !== 'running'));
});

test('keyboard closing measures the returning stack pose before restoring focus', async () => {
  const h = harness();
  const trigger = h.triggers[0];
  const image = trigger.images[0];
  let measuredReturning = false;
  image.computedStyle = () => {
    const returning = trigger.classList.contains('is-gallery-returning');
    measuredReturning ||= returning;
    return { transform: returning ? 'matrix(.9396926207859084, .3420201433256687, -.3420201433256687, .9396926207859084, 0, 0)' : 'none' };
  };
  await trigger.emit('click', { target: image, detail: 0 }); h.finishMotion();
  await h.close.emit('click');
  assert.equal(measuredReturning, true, 'the target is measured with its post-focus pose already applied');
  const returning = h.motions.findLast(motion => motion.target === h.transition);
  assert.match(returning.keyframes.at(-1).transform, /rotate\(20deg\)/);
  assert.equal(image.classList.contains('is-viewed'), true, 'the source remains hidden throughout the return');
  h.finishMotion();
  assert.equal(h.focused, trigger);
  assert.equal(h.focusHistory.at(-1).returning, true, 'focus returns before the temporary pose marker is removed');
  assert.equal(trigger.classList.contains('is-gallery-returning'), false);
  assert.equal(image.classList.contains('is-viewed'), false);
});

test('pointer closing expands the return pose only when hover will land on the original card', async () => {
  for (const [hover, clientX, expected] of [[true, 250, true], [true, 800, false], [false, 250, false]]) {
    const h = harness({ hover });
    await h.clickImage(); h.finishMotion();
    await h.gallery.emit('pointerdown', { target: h.close, clientX, clientY: 150 });
    await h.close.emit('click');
    assert.equal(h.triggers[0].classList.contains('is-gallery-returning'), expected);
    assert.equal(h.triggers[0].classList.contains('is-gallery-pointer-returning'), expected);
    h.finishMotion();
    assert.equal(h.triggers[0].classList.contains('is-gallery-returning'), false);
    assert.equal(h.triggers[0].classList.contains('is-gallery-pointer-returning'), false);
  }
});

test('Garden pointer return pose is measured for hover and cleared when keyboard closing takes over', async () => {
  for (const keyboardClose of [false, true]) {
    const h = harness();
    const trigger = h.triggers[0];
    const source = trigger.images[0];
    source.computedStyle = () => ({
      transform: trigger.classList.contains('is-gallery-pointer-returning')
        ? 'matrix(.9396926207859084, .3420201433256687, -.3420201433256687, .9396926207859084, 0, 0)'
        : 'none',
    });
    await h.clickImage(); h.finishMotion();
    await h.gallery.emit('pointerdown', { target: h.gallery, clientX: 250, clientY: 150 });
    if (keyboardClose) {
      await h.gallery.emit('keydown', { key: 'Escape' });
      await h.gallery.emit('cancel');
    } else {
      await h.gallery.emit('click');
    }
    const returning = h.motions.findLast(motion => motion.target === h.transition);
    assert.match(returning.keyframes.at(-1).transform, keyboardClose ? /rotate\(0deg\)/ : /rotate\(20deg\)/);
    assert.equal(trigger.classList.contains('is-gallery-pointer-returning'), !keyboardClose);
    await h.window.emit('resize');
    assert.equal(h.gallery.open, false);
    assert.equal(trigger.classList.contains('is-gallery-pointer-returning'), false);
  }
});

test('Escape, resize and reduced-motion changes clear source and return markers during closing', async () => {
  for (const interrupt of ['escape', 'resize', 'preference']) {
    const h = harness();
    await h.triggers[0].emit('click', { target: h.triggers[0].images[1], detail: 0 }); h.finishMotion();
    await h.close.emit('click');
    assert.equal(h.triggers[0].classList.contains('is-gallery-returning'), true);
    if (interrupt === 'escape') await h.gallery.emit('cancel');
    if (interrupt === 'resize') await h.window.emit('resize');
    if (interrupt === 'preference') {
      h.preference.matches = true;
      await h.preference.emit('change');
    }
    assert.equal(h.gallery.open, false, interrupt);
    assert.equal(h.triggers[0].classList.contains('is-gallery-returning'), false, interrupt);
    assert.equal(h.triggers[0].classList.contains('is-gallery-pointer-returning'), false, interrupt);
    assert.ok(h.triggers[0].images.every(image => !image.classList.contains('is-viewed')), interrupt);
    assert.ok(h.triggers[0].images.every(image => !image.classList.contains('is-gallery-source-frozen')), interrupt);
    assert.equal(h.outgoing.length, 0, interrupt);
    assert.ok(h.motions.every(motion => motion.playState !== 'running'), interrupt);
    assert.equal(h.closes, 1, interrupt);
  }
});
