import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const controlsSource = readFileSync(new URL('../video-controls.js', import.meta.url), 'utf8');
const gardenSource = readFileSync(new URL('../garden.js', import.meta.url), 'utf8');
function events(object = {}) {
  const callbacks = new Map();
  return Object.assign(object, {
    addEventListener(name, callback) { if (!callbacks.has(name)) callbacks.set(name, new Set()); callbacks.get(name).add(callback); },
    removeEventListener(name, callback) { callbacks.get(name)?.delete(callback); },
    emit(name, event = {}) { for (const callback of callbacks.get(name) || []) callback(event); },
  });
}
function classes(initial = []) {
  const values = new Set(initial);
  return { add(...names) { names.forEach(name => values.add(name)); }, remove(...names) { names.forEach(name => values.delete(name)); }, contains(name) { return values.has(name); },
    toggle(name, active = !values.has(name)) { if (active) values.add(name); else values.delete(name); return active; } };
}
function attributes(object = {}) {
  return events(Object.assign({ attrs: {}, setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return this.attrs[name] ?? null; } }, object));
}
function style() {
  return Object.defineProperties({}, {
    setProperty: { value(name, value) { this[name] = String(value); } },
    removeProperty: { value(name) { delete this[name]; } },
  });
}
function harness({ garden = true, reduced = false, blocked = false, pending = false, animated = false, blurOnMove = false, columns = 1, gridWidth = 600,
  gap = 20, mediaGap,
  cardSpecs = [{ category: 'prototype', height: 180 }, { category: 'prototype', height: 400 }] } = {}) {
  const preference = events({ matches: reduced }), mobile = events({ matches: true }), hover = events({ matches: true });
  let document;
  const buttons = ['all', 'prototype', 'research', 'media'].map(filter => {
    const counter = { dataset: {}, querySelector() { return null; } };
    return attributes({ dataset: { filter }, offsetLeft: 2, offsetWidth: 80,
      querySelector() { return counter; }, focus() { document.activeElement = this; }, counter });
  });
  const toggles = cardSpecs.map(() => attributes({ hidden: true }));
  const cards = cardSpecs.map(({ category, height, landscape = false, imageCount = 0, title = 'Artwork' }, index) => {
    const heading = { textContent: title };
    const stack = { style: style(), children: [],
      querySelectorAll() { return this.children; },
      append(...images) {
        images.forEach(image => {
          if (image.parentElement) image.parentElement.children.splice(image.parentElement.children.indexOf(image), 1);
          this.children.push(image);
          image.parentElement = this;
        });
      },
    };
    const card = attributes({
      dataset: { category, id: String(index), ...(category === 'media' ? { preview: '' } : {}) },
      classList: classes(['idea-card', ...(landscape ? ['idea-card--landscape'] : []), ...(category === 'research' ? ['idea-card--research'] : [])]),
      hidden: false, style: style(), offsetHeight: height, heading, stack,
      querySelector(selector) { return selector === 'h2' ? heading : selector.includes('idea-card__images') || selector.includes('idea-media-stack') ? stack : null; },
      querySelectorAll(selector) { return selector.includes('img') ? stack.children : []; },
      remove() { const index = this.parentElement.children.indexOf(this); if (index >= 0) this.parentElement.children.splice(index, 1); this.parentElement = null; },
      focus() { document.activeElement = this; },
    });
    Object.defineProperty(card, 'isConnected', { get() { return !!this.parentElement; } });
    stack.append(...Array.from({ length: imageCount }, (_, imageIndex) => attributes({
      style: style(), src: `artwork-${index}-${imageIndex}.png`, alt: `Artwork ${index}, image ${imageIndex}`,
    })));
    return card;
  });
  const seekBars = toggles.map(() => ({ hidden: true, style: { setProperty(name, value) { this[name] = value; } } }));
  const seeks = seekBars.map(parentElement => {
    const seek = attributes({ parentElement, value: 0, disabled: true });
    Object.defineProperty(seek, 'valueAsNumber', { get() { return Number(this.value); } });
    return seek;
  });
  const videos = cards.map((card, index) => attributes({
    attrs: garden ? {} : { 'aria-labelledby': `demo-${index}` }, dataset: { videoTitle: `Demo ${index + 1}` },
    controls: true, loop: false, paused: true, ended: false, playCalls: 0, blocked, currentTime: 0, duration: 10,
    rect: { width: 300, height: 200, top: 100, bottom: 300, left: 0, right: 300 },
    play() {
      this.playCalls++;
      if (this.blocked) return Promise.reject(new Error('Autoplay unavailable'));
      if (pending) return new Promise((resolve, reject) => { this.resolvePlay = () => { this.paused = false; this.emit('play'); resolve(); }; this.rejectPlay = reject; });
      this.paused = false; this.ended = false; this.emit('play'); return Promise.resolve();
    },
    pause() { if (this.paused) return; this.paused = true; this.emit('pause'); },
  }));
  const clips = videos.map((video, index) => ({
    classList: classes(), closest() { return cards[index]; }, getBoundingClientRect() { return video.rect; },
    contains(target) { return target === video || target === toggles[index] || target === seeks[index]; },
    querySelector(selector) { return selector === 'video' ? video : selector === '[data-play-toggle]' ? toggles[index] : selector === '[data-play-seek]' ? seeks[index] : null; },
  }));
  const indicator = { style: {} }, filters = { clientWidth: 340, querySelectorAll() { return buttons; }, querySelector() { return indicator; } };
  const status = { textContent: '' };
  const grid = events({ style: {}, dataset: {}, children: [...cards], classList: classes(), clientWidth: gridWidth,
    querySelectorAll(selector) {
      return selector === ':scope > .idea-card' ? [...this.children] : selector === ':scope > [data-preview]' ? this.children.filter(card => card.dataset.preview !== undefined) :
        selector === 'img' ? this.children.flatMap(card => card.stack.children) : selector === 'video' ? videos : selector === '.preview-play-media' ? clips : [];
    },
    contains(target) { return this.children.includes(target) || this.children.some(card => card.stack.children.includes(target)); },
    insertBefore(card, reference) {
      const oldIndex = this.children.indexOf(card);
      if (oldIndex >= 0) this.children.splice(oldIndex, 1);
      if (blurOnMove && document.activeElement === card) document.activeElement = null;
      const index = reference ? this.children.indexOf(reference) : this.children.length;
      this.children.splice(index, 0, card);
      card.parentElement = this;
    },
    getBoundingClientRect() { return { top: 100 }; },
  });
  cards.forEach(card => { card.parentElement = grid; });
  const animations = [];
  if (animated) grid.animate = (keyframes, options) => {
    let resolve, reject;
    const finished = new Promise((res, rej) => { resolve = res; reject = rej; });
    const animation = { keyframes, options, finished, cancelled: false,
      finish() { if (this.cancelled) return; grid.opacity = String(keyframes.at(-1).opacity); resolve(); },
      cancel() { this.cancelled = true; grid.opacity = '1'; reject(new Error('Animation cancelled')); },
    };
    grid.opacity = String(keyframes[0].opacity);
    animations.push(animation);
    return animation;
  };
  document = events({ hidden: false, activeElement: null, fonts: { ready: Promise.resolve() },
    querySelector(selector) { return selector === '.ideas-grid' ? grid : selector === '.ideas-filters' ? filters : null; },
    querySelectorAll(selector) { return selector === '.preview-play-media' ? clips : []; },
    getElementById(id) { return id === 'ideas-status' ? status : id.startsWith('demo-') ? { textContent: `Demo ${Number(id.slice(5)) + 1}` } : null; },
  });
  const matchMedia = query => query.includes('reduced-motion') ? preference : query.includes('hover') ? hover : mobile;
  const observers = [];
  class IntersectionObserver { constructor(callback, settings) { this.callback = callback; this.settings = settings; observers.push(this); } observe() {} disconnect() {} }
  let galleryOptions;
  const window = events({ innerWidth: 800, innerHeight: 800, matchMedia, IntersectionObserver, scrollTo() {},
    createImageGallery(options) { galleryOptions = options; },
  });
  const frames = new Map();
  let frameId = 0;
  const getComputedStyle = element => ({ opacity: element.opacity || '1', getPropertyValue(name) {
    return name === '--ideas-columns' ? String(columns) : name === '--ideas-gap' ? `${gap}px` :
      name === '--ideas-media-gap' && mediaGap !== undefined ? `${mediaGap}px` : '';
  } });
  const context = vm.createContext({ document, window, matchMedia, getComputedStyle, innerWidth: 800, innerHeight: 800,
    requestAnimationFrame(callback) { frames.set(++frameId, callback); return frameId; }, IntersectionObserver, Promise, console });
  vm.runInContext(controlsSource, context);
  if (garden) vm.runInContext(gardenSource, context); else window.createPreviewVideoController(document);
  const controller = window.createPreviewVideoController(garden ? grid : document);
  function flushFrames() {
    const pendingFrames = [...frames.values()];
    frames.clear();
    pendingFrames.forEach(callback => callback());
  }
  return { controller, videos, toggles, seeks, seekBars, clips, sourceCards: cards, buttons, document, window, preference, grid, status, animations,
    get cards() { return [...grid.children]; }, get galleryOptions() { return galleryOptions; },
    setLayout(mode, spacing = {}) {
      grid.dataset.columnMode = mode;
      if (spacing.gap !== undefined) gap = spacing.gap;
      if (spacing.mediaGap !== undefined) mediaGap = spacing.mediaGap;
      grid.emit('garden:layout');
      flushFrames();
    },
    resize(nextColumns, width) {
      columns = nextColumns;
      grid.clientWidth = width;
      window.emit('resize');
      flushFrames();
    },
    intersect(index = 0, ratio = 1) { observers[0].callback([{ target: clips[index], intersectionRatio: ratio }]); }, threshold: observers[0].settings.threshold };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const layoutCards = [
  { category: 'prototype', height: 180, landscape: true },
  { category: 'prototype', height: 400 },
  { category: 'prototype', height: 220 },
  { category: 'research', height: 80, landscape: true },
  { category: 'prototype', height: 170 },
  { category: 'media', height: 180, imageCount: 3 },
  { category: 'media', height: 140, imageCount: 3 },
  { category: 'media', height: 160, imageCount: 1 },
  { category: 'media', height: 180, imageCount: 3 },
];
const mixedOrder = ['0', '1', '5', '2', '3', '6', '4', '7', '8'];
const visibleIds = h => h.cards.filter(card => !card.hidden).map(card => card.dataset.id);
const byId = (h, id) => h.sourceCards.find(card => card.dataset.id === String(id));
const closeTo = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.01, message);
function assertPositionedLayout({ grid, cards }) {
  assert.equal(grid.classList.contains('is-positioned'), true);
  const visible = cards.filter(card => !card.hidden);
  const rectangles = visible.map(card => ({
    left: parseFloat(card.style.left), top: parseFloat(card.style.top), width: parseFloat(card.style.width), height: card.offsetHeight,
  }));
  rectangles.forEach((rect, index) => {
    assert.ok([rect.left, rect.top, rect.width].every(Number.isFinite), 'card coordinates and width are finite');
    assert.ok(rect.left >= 0 && rect.top >= 0 && rect.width > 0, 'card has a positive size within the grid');
    assert.ok(rect.left + rect.width <= grid.clientWidth + 0.01, 'card fits the available width');
    assert.ok(rect.top + rect.height <= parseFloat(grid.style.height), 'grid height contains the card');
    if (index) {
      const previous = rectangles[index - 1];
      assert.ok(rect.top > previous.top || (rect.top === previous.top && rect.left > previous.left), 'visual order follows DOM order');
    }
    rectangles.slice(index + 1).forEach(other => {
      assert.ok(rect.left + rect.width <= other.left || other.left + other.width <= rect.left ||
        rect.top + rect.height <= other.top || other.top + other.height <= rect.top, 'cards do not overlap');
    });
  });
}
test('pointer filtering changes the layout only after the old collection fades out', async () => {
  const h = harness({ animated: true, cardSpecs: layoutCards });
  const original = visibleIds(h);
  h.buttons[2].emit('click', { detail: 1 });
  assert.deepEqual(visibleIds(h), original, 'the old collection stays in place during its exit');
  assert.equal(h.animations[0].keyframes[0].opacity, '1', 'filtering starts at full brightness');
  assert.equal(h.animations[0].keyframes.at(-1).opacity, 0);
  h.animations[0].finish(); await tick();
  assert.deepEqual(visibleIds(h), ['3']);
  assert.equal(h.animations[1].keyframes[0].opacity, 0, 'the new layout is born invisible');
  h.animations[1].finish(); await tick();
  assert.equal(h.grid.opacity, '1');
  assert.equal(h.status.textContent, '1 entry shown in research.');
});
test('rapid pointer filtering retargets the visible opacity and only applies the newest request', async () => {
  const h = harness({ animated: true, cardSpecs: layoutCards });
  h.buttons[2].emit('click', { detail: 1 });
  h.grid.opacity = '.45';
  h.buttons[3].emit('click', { detail: 1 });
  assert.equal(h.animations[0].cancelled, true);
  assert.equal(h.animations[1].keyframes[0].opacity, '.45', 'an interrupted fade does not restart from full brightness');
  h.animations[0].finish(); await tick();
  assert.ok(visibleIds(h).includes('0'), 'the superseded Research request never changes the layout');
  h.animations[1].finish(); await tick();
  assert.ok(h.cards.filter(card => !card.hidden).every(card => card.dataset.category === 'media'));
  assert.equal(h.status.textContent, '4 entries shown in media.');
});
test('returning to the current filter cancels a pending category change', async () => {
  const h = harness({ animated: true, cardSpecs: layoutCards });
  const original = visibleIds(h);
  h.buttons[2].emit('click', { detail: 1 });
  h.buttons[0].emit('click', { detail: 1 });
  h.animations[0].finish(); h.animations[1].finish(); await tick();
  assert.deepEqual(visibleIds(h), original);
  assert.equal(h.grid.opacity, '1');
  assert.equal(h.animations.length, 2, 'returning to All only restores the interrupted opacity');
});
test('keyboard activation and reduced motion settle a pending pointer filter immediately', async () => {
  for (const method of ['keyboard', 'reduced']) {
    const h = harness({ animated: true, cardSpecs: layoutCards });
    h.buttons[2].emit('click', { detail: 1 });
    if (method === 'keyboard') h.buttons[2].emit('click', { detail: 0 });
    else { h.preference.matches = true; h.preference.emit('change'); }
    assert.deepEqual(visibleIds(h), ['3']);
    assert.equal(h.animations[0].cancelled, true);
    h.animations[0].finish(); await tick();
    assert.equal(h.animations.length, 1, 'settling the filter does not start another animation');
    assert.equal(h.grid.opacity, '1');
  }
});
test('desktop All reserves a Media lane and only the featured landscape Prototype spans the content columns', () => {
  const h = harness({ columns: 3, gridWidth: 960, cardSpecs: layoutCards });
  const columnWidth = (960 - 40) / 3;
  assert.equal(h.grid.dataset.layout, 'desktop-all');
  assertPositionedLayout(h);
  for (const card of h.cards) {
    const isMedia = card.dataset.category === 'media';
    const wide = card.dataset.id === '0';
    assert.equal(card.classList.contains('is-wide'), wide);
    closeTo(parseFloat(card.style.width), wide ? columnWidth * 2 + 20 : columnWidth, 'card width follows its span');
    if (isMedia) closeTo(parseFloat(card.style.left), (columnWidth + 20) * 2, 'all Media stays in the rightmost lane');
    else assert.ok(parseFloat(card.style.left) + parseFloat(card.style.width) <= columnWidth * 2 + 20.01, 'regular cards fit the two content columns');
  }
  assert.equal(parseFloat(byId(h, 1).style.left), 0, 'regular cards use the first content column');
  closeTo(parseFloat(byId(h, 2).style.left), columnWidth + 20, 'regular cards also use the second content column');
});
test('tablet All mixes Media after every two regular cards and keeps Research one column wide', () => {
  const h = harness({ columns: 2, gridWidth: 520, cardSpecs: layoutCards });
  assert.equal(h.grid.dataset.layout, 'mixed-all');
  assert.deepEqual(visibleIds(h), mixedOrder);
  assertPositionedLayout(h);
  assert.equal(parseFloat(byId(h, 0).style.width), 520);
  assert.equal(parseFloat(byId(h, 3).style.width), 250);
  assert.equal(parseFloat(byId(h, 1).style.width), 250);
  assert.equal(parseFloat(byId(h, 5).style.width), 250);
});
test('live equal-column mode removes featured spans, shares every lane, and restores the split layout', () => {
  const h = harness({ columns: 3, gridWidth: 960, cardSpecs: layoutCards });
  const originalOrder = visibleIds(h);
  const originalPositions = h.sourceCards.map(card => ({ ...card.style }));
  h.setLayout('equal');
  assert.equal(h.grid.dataset.layout, 'equal-all');
  assertPositionedLayout(h);
  assert.ok(h.cards.every(card => !card.classList.contains('is-wide')));
  h.cards.forEach(card => closeTo(parseFloat(card.style.width), (960 - 40) / 3, 'every card has one equal column'));
  assert.ok(new Set(h.cards.filter(card => card.dataset.category === 'media').map(card => card.style.left)).size > 1,
    'Media no longer stays in a reserved lane');
  h.setLayout('split');
  assert.equal(h.grid.dataset.layout, 'desktop-all');
  assert.deepEqual(visibleIds(h), originalOrder);
  assert.deepEqual(h.sourceCards.map(card => ({ ...card.style })), originalPositions);
  assertPositionedLayout(h);
});
test('equal-column mode survives filters and responsive changes without restoring featured spans', () => {
  const h = harness({ columns: 3, gridWidth: 960, cardSpecs: layoutCards });
  h.setLayout('equal');
  h.buttons[1].emit('click');
  assert.equal(h.grid.dataset.layout, 'filtered');
  h.resize(2, 520);
  assertPositionedLayout(h);
  h.buttons[0].emit('click');
  assert.equal(h.grid.dataset.layout, 'equal-all');
  assert.ok(h.cards.every(card => !card.classList.contains('is-wide') && parseFloat(card.style.width) === 250));
  assertPositionedLayout(h);
  h.resize(1, 360);
  assert.equal(h.grid.classList.contains('is-positioned'), false);
  h.cards.forEach(card => assert.deepEqual(card.style, { width: '', left: '', top: '' }));
  h.resize(3, 960);
  assert.equal(h.grid.dataset.layout, 'equal-all');
  assert.ok(h.cards.every(card => !card.classList.contains('is-wide')));
  assertPositionedLayout(h);
});
test('zero card gaps take effect through the live layout event', () => {
  const h = harness({ columns: 3, gridWidth: 960, cardSpecs: layoutCards });
  h.setLayout('equal', { gap: 0, mediaGap: 0 });
  assertPositionedLayout(h);
  h.cards.forEach(card => assert.equal(parseFloat(card.style.width), 320));
  assert.equal(byId(h, 1).style.left, '320px', 'horizontal gaps can reach zero');
  const firstColumn = h.cards.filter(card => card.style.left === '0px');
  assert.equal(parseFloat(firstColumn[1].style.top), firstColumn[0].offsetHeight, 'vertical gaps can reach zero');
});
test('the Media lane accepts zero spacing independently of regular card spacing', () => {
  const h = harness({ columns: 3, gridWidth: 960, gap: 20, mediaGap: 0, cardSpecs: layoutCards });
  assertPositionedLayout(h);
  const media = h.cards.filter(card => card.dataset.category === 'media');
  for (let index = 1; index < media.length; index++) {
    assert.equal(parseFloat(media[index].style.top), parseFloat(media[index - 1].style.top) + media[index - 1].offsetHeight);
  }
  assert.equal(byId(h, 1).style.top, '200px', 'regular cards retain their separate 20px gap');
});
test('Garden resets spans, coordinates and DOM order while resizing across both breakpoints', () => {
  const h = harness({ columns: 3, gridWidth: 960, cardSpecs: layoutCards });
  const desktopOrder = visibleIds(h);
  const desktopPositions = h.sourceCards.map(card => ({ ...card.style }));
  h.resize(2, 520);
  assertPositionedLayout(h);
  assert.deepEqual(visibleIds(h), mixedOrder);
  h.resize(1, 360);
  assert.equal(h.grid.classList.contains('is-positioned'), false);
  assert.equal(h.grid.dataset.layout, 'mixed-all');
  assert.equal(h.grid.style.height, '');
  assert.deepEqual(visibleIds(h), mixedOrder);
  assert.ok(h.cards.every(card => !card.classList.contains('is-wide')));
  h.cards.forEach(card => assert.deepEqual(card.style, { width: '', left: '', top: '' }));
  h.resize(2, 520);
  assertPositionedLayout(h);
  h.resize(3, 960);
  assert.equal(h.grid.dataset.layout, 'desktop-all');
  assert.deepEqual(visibleIds(h), desktopOrder);
  assert.deepEqual(h.sourceCards.map(card => ({ ...card.style })), desktopPositions);
  assertPositionedLayout(h);
});
test('every filtered category uses the full equal-width grid and All restores its Media lane', () => {
  const h = harness({ columns: 3, gridWidth: 960, cardSpecs: layoutCards });
  const originalOrder = visibleIds(h);
  const originalPositions = h.sourceCards.map(card => ({ ...card.style }));
  for (const filterIndex of [1, 2, 3]) {
    h.buttons[filterIndex].emit('click');
    assert.equal(h.grid.dataset.layout, 'filtered');
    assertPositionedLayout(h);
    const visible = h.cards.filter(card => !card.hidden);
    assert.ok(visible.every(card => card.dataset.category === h.buttons[filterIndex].dataset.filter));
    assert.ok(h.cards.every(card => !card.classList.contains('is-wide')));
    visible.forEach(card => closeTo(parseFloat(card.style.width), (960 - 40) / 3, 'filtered cards all have one-column widths'));
    assert.equal(visible[0].style.left, '0px', 'filtered items start in the first column');
    if (visible.length >= 3) closeTo(parseFloat(visible[2].style.left), ((960 - 40) / 3 + 20) * 2, 'the third column is available to the selected category');
    h.buttons[0].emit('click');
    assert.equal(h.grid.dataset.layout, 'desktop-all');
    assert.deepEqual(visibleIds(h), originalOrder);
    assert.deepEqual(h.sourceCards.map(card => ({ ...card.style })), originalPositions);
  }
});
test('filtered categories stay equal-width during phone and tablet resizes', () => {
  const h = harness({ columns: 3, gridWidth: 960, cardSpecs: layoutCards });
  h.buttons[1].emit('click');
  h.resize(1, 360);
  assert.deepEqual(visibleIds(h), ['0', '1', '2', '4']);
  assert.ok(h.cards.every(card => !card.classList.contains('is-wide')));
  h.resize(2, 520);
  assertPositionedLayout(h);
  assert.ok(h.cards.filter(card => !card.hidden).every(card => parseFloat(card.style.width) === 250));
  h.buttons[0].emit('click');
  assert.deepEqual(visibleIds(h), mixedOrder);
  assert.equal(parseFloat(byId(h, 0).style.width), 520);
});
test('resizing a reordered card preserves keyboard focus and a manually paused video', async () => {
  const h = harness({ columns: 3, gridWidth: 960, cardSpecs: layoutCards, blurOnMove: true });
  await tick();
  const focusedCard = byId(h, 2);
  focusedCard.focus();
  h.toggles[2].emit('click');
  assert.equal(h.videos[2].paused, true);
  for (const [columns, width] of [[2, 520], [1, 360], [3, 960]]) {
    h.resize(columns, width);
    await tick();
    assert.equal(h.document.activeElement, focusedCard, 'the same card retains focus after its DOM position changes');
    assert.equal(h.videos[2].paused, true, 'layout changes do not override an explicit Pause');
  }
});
test('Research remains one column wide in All even when its source image is marked landscape', () => {
  const h = harness({ columns: 3, gridWidth: 960, cardSpecs: [
    { category: 'research', height: 240, landscape: true }, { category: 'media', height: 180, imageCount: 3 },
  ] });
  assert.equal(byId(h, 0).classList.contains('is-wide'), false);
  closeTo(parseFloat(byId(h, 0).style.width), (960 - 40) / 3, 'Research keeps its one-column width');
  h.resize(2, 520);
  assert.equal(byId(h, 0).classList.contains('is-wide'), false);
  assert.equal(parseFloat(byId(h, 0).style.width), 250, 'Research also stays narrow in the two-column layout');
});
test('standalone media images share one gallery without changing collection counts', () => {
  const h = harness({ cardSpecs: [
    { category: 'prototype', height: 180 },
    { category: 'media', height: 180, imageCount: 1, title: 'First study' },
    { category: 'media', height: 180, imageCount: 3, title: 'Existing group' },
    { category: 'research', height: 180, landscape: true },
    { category: 'media', height: 180, imageCount: 1, title: 'Second study' },
    { category: 'media', height: 180, imageCount: 1, title: 'Third study' },
  ] });
  const shared = byId(h, 1), existing = byId(h, 2);
  assert.equal(h.cards.length, 4, 'three source entries share one displayed card');
  assert.equal(h.buttons[0].getAttribute('aria-label'), 'All, 6 entries');
  assert.equal(h.buttons[3].getAttribute('aria-label'), 'Media, 4 entries');
  assert.equal(shared.dataset.entryCount, '3');
  assert.equal(h.galleryOptions.triggers.length, 2);
  assert.deepEqual([...h.galleryOptions.getImages(shared)].map(image => image.src), ['artwork-1-0.png', 'artwork-4-0.png', 'artwork-5-0.png']);
  assert.equal(h.galleryOptions.getTitle(shared), 'Media');
  assert.equal(h.galleryOptions.getTitle(existing), 'Existing group');
  assert.equal(h.galleryOptions.getImages(existing).length, 3, 'existing groups keep their own gallery');
  h.buttons[3].emit('click');
  assert.equal(h.cards.filter(card => !card.hidden).length, 2);
  assert.equal(h.status.textContent, '4 entries shown in media.');
  h.buttons[0].emit('click');
  assert.equal(h.status.textContent, '6 entries shown.');
});
test('a lone standalone image keeps its title, gallery and static fan position', () => {
  const h = harness({ cardSpecs: [{ category: 'media', height: 180, imageCount: 1, title: 'One study' }] });
  const card = h.cards[0];
  assert.equal(h.cards.length, 1);
  assert.equal(h.galleryOptions.getTitle(card), 'One study');
  assert.equal(h.galleryOptions.getImages(card).length, 1);
  assert.equal(card.classList.contains('idea-card--group'), false);
  assert.equal(card.stack.children[0].style['--media-offset'], '0');
  assert.equal(h.buttons[3].getAttribute('aria-label'), 'Media, 1 entry');
});
test('grouped galleries pause the shared videos and resume them on close', async () => {
  const h = harness(); await tick();
  h.galleryOptions.onOpen();
  assert.ok(h.videos.every(video => video.paused));
  h.galleryOptions.onClose(); await tick();
  assert.ok(h.videos.every(video => !video.paused));
});
test('homepage and Garden initialize the same controller with their original loop policies', async () => {
  const home = harness({ garden: false }), garden = harness(); await tick();
  assert.equal(home.threshold, 0.25); assert.equal(garden.threshold, 0.01);
  for (const h of [home, garden]) {
    assert.ok(h.videos.every(video => !video.paused && video.muted && video.defaultMuted && video.playsInline));
    assert.ok(h.videos.every(video => !video.controls)); assert.ok(h.toggles.every(toggle => !toggle.hidden));
    assert.equal(h.toggles[0].attrs['aria-label'], 'Pause Demo 1');
  }
  assert.ok(home.videos.every(video => !video.loop)); assert.ok(garden.videos.every(video => video.loop));
});
test('manual pause persists and the shared seek bar updates time without restarting playback', async () => {
  const h = harness(); await tick(); h.toggles[0].emit('click'); h.controller.sync(); await tick();
  assert.equal(h.videos[0].paused, true); assert.equal(h.toggles[0].attrs['aria-label'], 'Play Demo 1');
  h.seeks[0].value = 6.5; h.seeks[0].emit('input');
  assert.equal(h.videos[0].currentTime, 6.5); assert.equal(h.videos[0].paused, true);
  assert.equal(h.seekBars[0].style['--play-progress'], '65%'); assert.equal(h.seeks[0].attrs['aria-valuetext'], '6 of 10 seconds');
  h.videos[0].currentTime = 8; h.videos[0].emit('timeupdate');
  assert.equal(h.seeks[0].value, 8); assert.equal(h.seekBars[0].style['--play-progress'], '80%');
});
test('Garden filters, offscreen clips, and background tabs pause and resume through the shared controller', async () => {
  const h = harness(); await tick(); h.buttons[3].emit('click'); assert.ok(h.videos.every(video => video.paused));
  h.buttons[0].emit('click'); await tick(); assert.ok(h.videos.every(video => !video.paused));
  h.videos[0].rect = { ...h.videos[0].rect, top: 900, bottom: 1100 }; h.intersect(0, 0);
  assert.equal(h.videos[0].paused, true); assert.equal(h.videos[1].paused, false);
  h.document.hidden = true; h.document.emit('visibilitychange'); assert.ok(h.videos.every(video => video.paused));
  h.document.hidden = false; h.document.emit('visibilitychange'); await tick();
  assert.equal(h.videos[0].paused, true); assert.equal(h.videos[1].paused, false);
});
test('reduced motion defaults to paused; explicit Play works and Garden resets it on a preference change', async () => {
  const h = harness({ reduced: true }); await tick();
  assert.ok(h.videos.every(video => video.paused)); assert.equal(h.videos[0].playCalls, 0);
  h.toggles[0].emit('click'); await tick(); assert.equal(h.videos[0].paused, false);
  h.preference.emit('change'); assert.equal(h.videos[0].paused, true);
});
test('blocked autoplay reveals controls and retries only after explicit Play', async () => {
  const h = harness({ blocked: true }); await tick();
  assert.equal(h.videos[0].playCalls, 1); assert.equal(h.toggles[0].hidden, false); assert.equal(h.toggles[0].attrs['aria-label'], 'Play Demo 1');
  assert.ok(h.clips.some(clip => clip.classList.contains('is-controls-revealed')));
  h.intersect(); h.controller.sync(); await tick(); assert.equal(h.videos[0].playCalls, 1);
  h.videos[0].blocked = false; h.toggles[0].emit('click'); await tick(); assert.equal(h.videos[0].playCalls, 2); assert.equal(h.videos[0].paused, false);
});
test('a filter change while play is pending cannot start a hidden video', async () => {
  const h = harness({ pending: true }); h.buttons[3].emit('click'); h.videos.forEach(video => video.resolvePlay()); await tick();
  assert.ok(h.videos.every(video => video.paused));
});
test('touch reveals the same controls until tapping elsewhere', async () => {
  const h = harness(); await tick(); h.toggles[0].emit('click', { pointerType: 'touch', detail: 1 });
  assert.equal(h.clips[0].classList.contains('is-controls-revealed'), true);
  h.toggles[1].emit('click', { pointerType: 'touch', detail: 1 }); assert.equal(h.clips[0].classList.contains('is-controls-revealed'), false); assert.equal(h.clips[1].classList.contains('is-controls-revealed'), true);
  h.document.emit('pointerdown', { target: {} }); assert.equal(h.clips[1].classList.contains('is-controls-revealed'), false);
});
test('an interrupted play promise can resume after filtering back without requiring a manual retry', async () => {
  const h = harness({ pending: true }); h.buttons[3].emit('click'); h.buttons[0].emit('click');
  const interrupted = Object.assign(new Error('play interrupted by pause'), { name: 'AbortError' });
  h.videos.forEach(video => { const reject = video.rejectPlay; video.play = function () { this.playCalls++; this.paused = false; this.emit('play'); return Promise.resolve(); }; reject(interrupted); });
  await tick(); assert.ok(h.videos.every(video => !video.paused && video.playCalls === 2));
});
