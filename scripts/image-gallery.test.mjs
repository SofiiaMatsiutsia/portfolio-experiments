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

function harness({ reduced = false, animate = true, customAdapter = false } = {}) {
  const motions = [];
  let focused;
  let opens = 0;
  let closes = 0;
  const classes = () => {
    const names = new Set();
    return { add(name) { names.add(name); }, remove(name) { names.delete(name); }, contains(name) { return names.has(name); } };
  };
  function element(tag = 'div') {
    const attributes = new Map();
    const node = events({
      tagName: tag.toUpperCase(), dataset: {}, children: [], classList: classes(), hidden: false,
      style: { setProperty(name, value) { this[name] = String(value); } },
      bounds: { left: 200, top: 100, width: 300, height: 450, right: 500, bottom: 550 },
      setAttribute(name, value) { attributes.set(name, String(value)); },
      getAttribute(name) { return attributes.get(name) ?? null; },
      hasAttribute(name) { return attributes.has(name); },
      removeAttribute(name) { attributes.delete(name); },
      toggleAttribute(name, active) { if (active) attributes.set(name, ''); else attributes.delete(name); },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      getBoundingClientRect() { return this.bounds; },
      focus() { focused = this; },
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
  const transition = element('img'), thumbnails = element(), status = element('p'), imageLink = element('a');
  imageLink.hidden = true;
  transition.hidden = true;
  if (!animate) panel.animate = undefined;
  const parts = new Map([
    ['.preview-gallery__panel', panel], ['[data-gallery-title-output]', title], ['[data-gallery-close]', close],
    ['[data-gallery-active]', artwork], ['.preview-gallery__transition', transition],
    ['[data-gallery-thumbnails]', thumbnails], ['[data-gallery-status]', status], ['[data-gallery-image-link]', imageLink],
  ]);
  gallery.querySelector = selector => parts.get(selector) ?? null;
  const triggers = ['Silver studies', 'Forest studies'].map((name, group) => {
    const trigger = element('a');
    trigger.dataset.galleryTitle = name;
    trigger.images = Array.from({ length: 3 }, (_, index) => {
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
  const window = events({ innerHeight: 900, matchMedia: () => preference });
  const getComputedStyle = node => ({
    opacity: '1', transform: 'none', objectPosition: '50% 50%', borderTopLeftRadius: '12px',
    width: `${node.bounds.width}px`, height: `${node.bounds.height}px`, overflowX: 'visible',
    clipPath: 'inset(0px 0px 0px 0px round 4px)',
  });
  class DOMMatrixReadOnly { constructor() { this.a = 1; this.b = 0; } }
  vm.runInNewContext(source, { window, document, getComputedStyle, DOMMatrixReadOnly, console });
  const options = { gallery, onOpen() { opens++; }, onClose() { closes++; } };
  if (customAdapter) Object.assign(options, { triggers, getImages: trigger => trigger.images, getTitle: trigger => `Garden: ${trigger.dataset.galleryTitle}` });
  window.createImageGallery(options);
  return { gallery, panel, title, close, artwork, transition, thumbnails, status, imageLink, triggers, root, preference, window, motions,
    get focused() { return focused; }, get opens() { return opens; }, get closes() { return closes; },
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
});
