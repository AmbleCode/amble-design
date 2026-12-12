/**
 * The script injected at the top of the interactive preview document. It is written for this
 * add-on: it does the three jobs the panel needs from inside the sandboxed frame.
 *
 *   1. Comment mode: outline the hovered element, turn a click into one `pick` message (CSS path,
 *      tag, text snippet, click position) and draw numbered pins for the saved comments.
 *   2. Tweaks: set `--tweak-*` custom properties and fire a `amble-tweaks` event on window.
 *   3. Report `ready`, pin clicks and Escape to the panel.
 *   4. Edit mode: the same hover outline, but a click reports what the panel needs to edit the
 *      element in place (`edit-select`: path, tag, text of a text-only element, a short list of
 *      computed styles and attributes). The frame never changes the design itself; the panel
 *      sends the edit to the host, which patches the stored source, and the frame reloads.
 *
 * The in-frame overlay that posts element selections to the host, and the tweak update message,
 * follow earlier MIT work. Copyright (c) 2026 OpenCoworkAI Contributors (MIT;
 * see ../../NOTICE.md). This code is a fresh implementation: it draws into a shadow root instead
 * of changing the design's own styles, and it authenticates every message in both directions.
 *
 * Trust model: the frame is sandboxed with `allow-scripts` only, so it has an opaque origin and
 * can reach nothing but `postMessage`. Messages it accepts must come from `window.parent` and
 * carry the per-frame nonce. The host puts it in a `data-amble-nonce` attribute on the script tag; the
 * script reads it into this closure and the script element is removed, and it captures `postMessage` before any design script can replace it.
 * The panel still treats everything the frame sends as untrusted data (see bridge-protocol.ts).
 *
 * The text must be identical for every frame: the desktop renderer's Content-Security-Policy admits
 * this script by hash (build-design-overlay.mjs writes the digest), because a srcdoc frame inherits
 * the app's policy and a per-frame nonce cannot be allow-listed.
 *
 * Constraints on this source: ES5 syntax, no `</script` and no `<!--` sequence anywhere, and no
 * template interpolation or backtick.
 */
export const OVERLAY_RUNTIME_SOURCE = String.raw`(function () {
  'use strict';
  var script = document.currentScript;
  var NONCE = script && script.getAttribute ? String(script.getAttribute('data-amble-nonce') || '') : '';
  if (!/^[0-9a-f]{32}$/.test(NONCE)) return;
  var owner = window.parent;
  if (!owner || owner === window) return;
  var send = owner.postMessage;
  var NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
  var PIN_ID = /^c[0-9a-f]{8,16}$/;
  var TAG = /^[a-z][a-z0-9-]{0,39}$/;
  var COLOR = /^(#[0-9a-fA-F]{3,8}|rgba?\([0-9., %]{1,40}\))$/;
  var mode = 'off';
  var EDIT_STYLES = ['color', 'background-color', 'font-size', 'font-weight', 'font-style', 'text-align', 'line-height', 'letter-spacing',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'border-top-left-radius', 'opacity'];
  var EDIT_ATTRS = ['alt', 'title', 'aria-label', 'href', 'placeholder'];
  var NO_TEXT = { script: 1, style: 1, textarea: 1, title: 1, br: 1, hr: 1, img: 1, input: 1, svg: 1, video: 1, audio: 1, canvas: 1, iframe: 1 };
  var pins = [];
  var focusId = null;
  var pinLabel = '{n}';
  var colors = { accent: '#6d5ef6', text: '#ffffff' };
  var host = null, layer = null, box = null, tip = null, cursorStyle = null;
  var buttons = Object.create(null);
  var located = Object.create(null);
  var missingKey = null;
  var frame = 0;
  var ticks = 0;
  var selected = null, selectedSelector = null, selectedTag = null;
  var hud = null, hudMargin = null, hudPadding = null, hudContent = null, bar = null;
  var editing = null, editBefore = '', editSelector = null, editTag = null;

  if (script && script.parentNode) script.parentNode.removeChild(script);

  function post(message) {
    message.ambleDesign = 1;
    message.nonce = NONCE;
    try { send.call(owner, message, '*'); } catch (error) { /* parent gone */ }
  }
  function norm(text) { return String(text || '').replace(/\s+/g, ' ').trim(); }
  function clamp(value) { return value < 0 ? 0 : value > 1 ? 1 : value; }
  function escapeIdent(value) {
    if (window.CSS && window.CSS.escape) return window.CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, function (ch) { return '\\' + ch; });
  }

  function cssPath(element) {
    var parts = [];
    var node = element;
    var root = document.documentElement;
    while (node && node.nodeType === 1 && node !== root) {
      if (node.id) {
        var found = document.querySelectorAll('#' + escapeIdent(node.id));
        if (found.length === 1 && found[0] === node) { parts.unshift('#' + escapeIdent(node.id)); break; }
      }
      var tag = node.tagName.toLowerCase();
      var index = 1, same = false, sibling = node.previousElementSibling;
      while (sibling) { if (sibling.tagName === node.tagName) { index++; same = true; } sibling = sibling.previousElementSibling; }
      sibling = node.nextElementSibling;
      while (!same && sibling) { if (sibling.tagName === node.tagName) same = true; sibling = sibling.nextElementSibling; }
      parts.unshift(same ? tag + ':nth-of-type(' + index + ')' : tag);
      node = node.parentElement;
    }
    var path = parts.join(' > ');
    while (path.length > 1900 && parts.length > 1) { parts.shift(); path = parts.join(' > '); }
    return path || 'body';
  }

  function byText(tag, snippet) {
    var list = document.getElementsByTagName(tag);
    var count = Math.min(list.length, 1500);
    for (var i = 0; i < count; i++) {
      if (norm(list[i].textContent).indexOf(snippet) === 0) return list[i];
    }
    return null;
  }
  function locate(pin) {
    var cached = located[pin.id];
    if (cached && cached.key === pin.selector) {
      if (cached.element && cached.element.isConnected) return cached.element;
      if (!cached.element && ticks % 4 !== 0) return null;
    }
    var element = null;
    try { element = document.querySelector(pin.selector); } catch (error) { element = null; }
    if (element && element.tagName.toLowerCase() !== pin.tag) element = null;
    if (!element && pin.snippet) element = byText(pin.tag, pin.snippet);
    located[pin.id] = { key: pin.selector, element: element };
    return element;
  }

  var STYLE = '.box{position:fixed;display:none;box-sizing:border-box;border:2px solid var(--accent);' +
    'background:rgba(109,94,246,.12);border-radius:3px;pointer-events:none}' +
    '.tip{position:fixed;display:none;font:600 11px/1 system-ui,sans-serif;padding:3px 6px;border-radius:4px;' +
    'background:var(--accent);color:var(--text);pointer-events:none;white-space:nowrap}' +
    '.pin{all:unset;position:fixed;box-sizing:border-box;width:22px;height:22px;margin:-11px 0 0 -11px;' +
    'border-radius:50%;background:var(--accent);color:var(--text);font:700 11px/18px system-ui,sans-serif;' +
    'text-align:center;cursor:pointer;pointer-events:auto;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4)}' +
    '.pin.resolved{background:#6b7280;color:#fff;opacity:.85}' +
    '.pin.active{transform:scale(1.2);box-shadow:0 0 0 3px var(--accent),0 2px 6px rgba(0,0,0,.4)}' +
    '.pin:focus-visible{box-shadow:0 0 0 3px #000,0 0 0 5px #fff}' +
    '.hud{position:fixed;display:none;pointer-events:none}' +
    '.band{position:absolute;box-sizing:border-box;pointer-events:none}' +
    '.band.margin{background:rgba(255,193,7,.16);border:1px dashed rgba(180,120,0,.65)}' +
    '.band.padding{background:rgba(76,175,80,.18);border:1px dashed rgba(30,120,50,.65)}' +
    '.band.content{border:2px solid var(--accent);border-radius:2px}' +
    '.bar{position:fixed;display:none;box-sizing:border-box;gap:2px;padding:3px;border-radius:8px;' +
    'background:#111827;box-shadow:0 4px 14px rgba(0,0,0,.35);pointer-events:auto;z-index:1}' +
    '.bar button{all:unset;box-sizing:border-box;min-width:26px;height:26px;padding:0 6px;border-radius:5px;' +
    'color:#f9fafb;font:600 12px/26px system-ui,sans-serif;text-align:center;cursor:pointer;' +
    'pointer-events:auto;white-space:nowrap}' +
    '.bar button:hover,.bar button:focus-visible{background:rgba(255,255,255,.16);outline:none}' +
    '.bar .sep{width:1px;height:18px;margin:4px 2px;background:rgba(255,255,255,.25)}';

  function applyColors() {
    if (!host || !host.style || !host.style.setProperty) return;
    host.style.setProperty('--accent', colors.accent);
    host.style.setProperty('--text', colors.text);
  }
  function make(tag, cls) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    return node;
  }
  function on(node, name, fn) {
    if (node && node.addEventListener) node.addEventListener(name, fn);
  }
  function addBarButton(label, title, action) {
    if (!bar) return;
    var button = make('button', '');
    button.textContent = label;
    if (button.setAttribute) button.setAttribute('aria-label', title);
    if (button.setAttribute) button.setAttribute('title', title);
    if (button.setAttribute) button.setAttribute('type', 'button');
    on(button, 'click', function (event) {
      if (event && event.preventDefault) event.preventDefault();
      if (event && event.stopPropagation) event.stopPropagation();
      toolbarAction(action);
    });
    bar.appendChild(button);
  }
  function ensureHost() {
    if (host && host.isConnected) return true;
    var root = document.documentElement;
    if (!root) return false;
    host = document.createElement('amble-design-overlay');
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;pointer-events:none;';
    var shadow = host;
    try { shadow = host.attachShadow({ mode: 'open' }); } catch (error) { shadow = host; }
    var style = document.createElement('style');
    style.textContent = STYLE;
    box = make('div', 'box');
    tip = make('div', 'tip');
    layer = make('div', 'layer');
    on(layer, 'click', onLayerClick);
    shadow.appendChild(style);
    shadow.appendChild(box);
    shadow.appendChild(tip);
    shadow.appendChild(layer);
    hud = make('div', 'hud');
    hudMargin = make('div', 'band margin');
    hudPadding = make('div', 'band padding');
    hudContent = make('div', 'band content');
    hud.appendChild(hudMargin);
    hud.appendChild(hudPadding);
    hud.appendChild(hudContent);
    shadow.appendChild(hud);
    bar = make('div', 'bar');
    addBarButton('T', 'Edit text in place', 'text');
    addBarButton('B', 'Bold', 'bold');
    addBarButton('L', 'Align left', 'left');
    addBarButton('C', 'Align centre', 'center');
    addBarButton('R', 'Align right', 'right');
    shadow.appendChild(bar);
    buttons = Object.create(null);
    applyColors();
    root.appendChild(host);
    return true;
  }

  function onLayerClick(event) {
    var target = event.target;
    var id = target && target.getAttribute ? target.getAttribute('data-id') : null;
    if (!id || !PIN_ID.test(id)) return;
    event.stopPropagation();
    post({ type: 'pin-click', id: id });
  }

  function render() {
    if (!pins.length && !host) return;
    if (!ensureHost()) return;
    var seen = Object.create(null);
    var missing = [];
    var width = window.innerWidth, height = window.innerHeight;
    for (var i = 0; i < pins.length; i++) {
      var pin = pins[i];
      seen[pin.id] = true;
      var button = buttons[pin.id];
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('data-id', pin.id);
        layer.appendChild(button);
        buttons[pin.id] = button;
      }
      button.textContent = String(pin.number);
      button.className = 'pin' + (pin.resolved ? ' resolved' : '') + (pin.id === focusId ? ' active' : '');
      button.setAttribute('aria-label', pinLabel.replace('{n}', String(pin.number)));
      var element = locate(pin);
      if (!element) { missing.push(pin.id); button.style.display = 'none'; continue; }
      var rect = element.getBoundingClientRect();
      var visible = rect.bottom >= 0 && rect.top <= height && rect.right >= 0 && rect.left <= width &&
        (rect.width > 0 || rect.height > 0 || element.getClientRects().length > 0);
      button.style.display = visible ? 'block' : 'none';
      button.style.left = Math.round(rect.left + pin.x * rect.width) + 'px';
      button.style.top = Math.round(rect.top + pin.y * rect.height) + 'px';
    }
    for (var id in buttons) {
      if (!seen[id]) {
        if (buttons[id].parentNode) buttons[id].parentNode.removeChild(buttons[id]);
        delete buttons[id];
        delete located[id];
      }
    }
    var key = missing.join(',');
    if (key !== missingKey) {
      missingKey = key;
      post({ type: 'pins-state', missing: missing, total: pins.length });
    }
  }
  function schedule() {
    if (frame || (!pins.length && !host)) return;
    var run = function () { frame = 0; render(); if (selected) drawSelection(); };
    if (window.requestAnimationFrame) frame = window.requestAnimationFrame(run);
    else frame = window.setTimeout(run, 16);
  }

  function setCursor(on) {
    if (on && !cursorStyle) {
      cursorStyle = document.createElement('style');
      cursorStyle.textContent = '*{cursor:crosshair !important}';
      (document.head || document.documentElement).appendChild(cursorStyle);
    } else if (!on && cursorStyle) {
      if (cursorStyle.parentNode) cursorStyle.parentNode.removeChild(cursorStyle);
      cursorStyle = null;
    }
  }
  function hideBox() {
    if (box) box.style.display = 'none';
    if (tip) tip.style.display = 'none';
  }

  // --- In-frame editing: box-model HUD, floating toolbar, inline text ---------------------------

  var TEXT_TAGS = { script: 1, style: 1, textarea: 1, title: 1, br: 1, hr: 1, img: 1, input: 1,
    svg: 1, video: 1, audio: 1, canvas: 1, iframe: 1, select: 1, option: 1 };

  function number(value) {
    var parsed = parseFloat(value);
    return isFinite(parsed) ? parsed : 0;
  }
  function side(style, name) {
    if (!style || !style.getPropertyValue) return 0;
    return number(style.getPropertyValue(name));
  }
  function place(node, left, top, width, height) {
    if (!node) return;
    node.style.left = Math.round(left) + 'px';
    node.style.top = Math.round(top) + 'px';
    node.style.width = Math.max(0, Math.round(width)) + 'px';
    node.style.height = Math.max(0, Math.round(height)) + 'px';
  }
  function canInline(element) {
    if (!element || element.nodeType !== 1) return false;
    var tag = element.tagName.toLowerCase();
    if (TEXT_TAGS[tag]) return false;
    return !element.children || element.children.length === 0;
  }
  function hideSelection() {
    if (hud) hud.style.display = 'none';
    if (bar) bar.style.display = 'none';
  }
  function clearSelection() {
    selected = null;
    selectedSelector = null;
    selectedTag = null;
    hideSelection();
  }
  function drawSelection() {
    if (!selected || selected.isConnected === false) { hideSelection(); return; }
    if (!ensureHost()) { hideSelection(); return; }
    var rect;
    try { rect = selected.getBoundingClientRect(); } catch (error) { hideSelection(); return; }
    if (!rect || (rect.width <= 0 && rect.height <= 0)) { hideSelection(); return; }
    var computed = null;
    try { computed = window.getComputedStyle ? window.getComputedStyle(selected) : null; } catch (error) { computed = null; }
    var mt = side(computed, 'margin-top'), mr = side(computed, 'margin-right');
    var mb = side(computed, 'margin-bottom'), ml = side(computed, 'margin-left');
    var bt = side(computed, 'border-top-width'), br = side(computed, 'border-right-width');
    var bb = side(computed, 'border-bottom-width'), bl = side(computed, 'border-left-width');
    var pt = side(computed, 'padding-top'), pr = side(computed, 'padding-right');
    var pb = side(computed, 'padding-bottom'), pl = side(computed, 'padding-left');
    var width = window.innerWidth, height = window.innerHeight;

    hud.style.display = 'block';
    hud.style.left = '0px';
    hud.style.top = '0px';
    hud.style.width = '0px';
    hud.style.height = '0px';
    place(hudMargin, rect.left - ml, rect.top - mt, rect.width + ml + mr, rect.height + mt + mb);
    place(hudPadding, rect.left + bl, rect.top + bt, rect.width - bl - br, rect.height - bt - bb);
    place(hudContent, rect.left + bl + pl, rect.top + bt + pt,
      rect.width - bl - br - pl - pr, rect.height - bt - bb - pt - pb);

    var anchorTop = rect.top - mt;
    var barLeft = Math.max(4, Math.min(width - 190, rect.left - ml));
    var barTop = anchorTop - 36;
    if (barTop < 4) barTop = Math.min(height - 40, rect.top + rect.height + mb + 6);
    bar.style.display = 'flex';
    bar.style.left = Math.round(barLeft) + 'px';
    bar.style.top = Math.round(barTop) + 'px';
  }
  function weightOf(element) {
    try {
      var computed = window.getComputedStyle ? window.getComputedStyle(element) : null;
      var raw = computed && computed.getPropertyValue ? computed.getPropertyValue('font-weight') : '';
      var weight = parseInt(raw, 10);
      return isFinite(weight) ? weight : 400;
    } catch (error) {
      return 400;
    }
  }
  function toolbarAction(action) {
    if (!selected || !selectedSelector) return;
    if (action === 'text') { startInline(selected); return; }
    if (action === 'bold') {
      post({ type: 'edit-style', selector: selectedSelector, tag: selectedTag,
        property: 'font-weight', value: weightOf(selected) >= 600 ? '400' : '700' });
      return;
    }
    if (action === 'left' || action === 'center' || action === 'right') {
      post({ type: 'edit-style', selector: selectedSelector, tag: selectedTag,
        property: 'text-align', value: action });
    }
  }
  function select(element) {
    selected = element;
    selectedSelector = cssPath(element);
    selectedTag = element.tagName.toLowerCase();
    drawSelection();
  }
  function startInline(element) {
    if (!canInline(element)) return;
    if (editing) finishInline(true);
    editing = element;
    editBefore = String(element.textContent || '');
    editSelector = selectedSelector || cssPath(element);
    editTag = element.tagName.toLowerCase();
    if (element.setAttribute) element.setAttribute('contenteditable', 'true');
    try { element.focus(); } catch (error) { /* not focusable */ }
    try {
      if (document.createRange && window.getSelection) {
        var range = document.createRange();
        range.selectNodeContents(element);
        var selection = window.getSelection();
        if (selection) {
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }
    } catch (error) { /* selection unavailable */ }
    if (bar) bar.style.display = 'none';
  }
  function finishInline(save) {
    if (!editing) return;
    var element = editing, before = editBefore, selector = editSelector, tag = editTag;
    editing = null;
    editBefore = '';
    editSelector = null;
    editTag = null;
    if (element.removeAttribute) element.removeAttribute('contenteditable');
    var after = String(element.textContent || '');
    if (!save) {
      try { element.textContent = before; } catch (error) { /* ignore */ }
    } else if (after !== before) {
      post({ type: 'edit-text', selector: selector, tag: tag, before: before, after: after });
    }
    drawSelection();
  }
  function isEditingTarget(target) {
    if (!editing || !target) return false;
    if (target === editing) return true;
    return !!(editing.contains && editing.contains(target));
  }
  function fromHost(event) {
    var path = event.composedPath ? event.composedPath() : [];
    return !!host && path.indexOf(host) >= 0;
  }
  function onHover(event) {
    if (mode === 'off' || fromHost(event)) return;
    var element = event.target;
    if (!element || element.nodeType !== 1 || element === document.documentElement || !ensureHost()) { hideBox(); return; }
    var rect = element.getBoundingClientRect();
    box.style.display = 'block';
    box.style.left = rect.left + 'px';
    box.style.top = rect.top + 'px';
    box.style.width = rect.width + 'px';
    box.style.height = rect.height + 'px';
    tip.textContent = element.tagName.toLowerCase();
    tip.style.display = 'block';
    tip.style.left = Math.max(0, rect.left) + 'px';
    tip.style.top = Math.max(0, rect.top - 18) + 'px';
  }
  function editInfo(element) {
    var tag = element.tagName.toLowerCase();
    var rect = element.getBoundingClientRect();
    var text = null;
    if (!NO_TEXT[tag] && element.children && element.children.length === 0) {
      var raw = String(element.textContent || '');
      if (raw.length <= 5000) text = raw;
    }
    var styles = {};
    if (typeof window.getComputedStyle === 'function') {
      var computed = window.getComputedStyle(element);
      for (var i = 0; i < EDIT_STYLES.length; i++) {
        var value = computed.getPropertyValue(EDIT_STYLES[i]);
        if (typeof value === 'string' && value.length <= 120) styles[EDIT_STYLES[i]] = value;
      }
    }
    var attrs = {};
    for (var j = 0; j < EDIT_ATTRS.length; j++) {
      var attr = element.getAttribute ? element.getAttribute(EDIT_ATTRS[j]) : null;
      if (typeof attr === 'string' && attr.length <= 500) attrs[EDIT_ATTRS[j]] = attr;
    }
    return {
      type: 'edit-select',
      selector: cssPath(element),
      tag: tag,
      text: text,
      styles: styles,
      attrs: attrs,
      rect: { left: rect.left + (window.pageXOffset || 0), top: rect.top + (window.pageYOffset || 0), width: rect.width, height: rect.height }
    };
  }
  function onPick(event) {
    var element = event.target;
    if (!element || element.nodeType !== 1) return;
    if (element === document.documentElement) element = document.body || element;
    if (mode === 'edit') { post(editInfo(element)); select(element); return; }
    var rect = element.getBoundingClientRect();
    var w = rect.width > 0 ? rect.width : 1, h = rect.height > 0 ? rect.height : 1;
    var keyboard = event.detail === 0;
    post({
      type: 'pick',
      selector: cssPath(element),
      tag: element.tagName.toLowerCase(),
      snippet: norm(element.textContent).slice(0, 80),
      point: keyboard ? { x: 0.5, y: 0.5 } : { x: clamp((event.clientX - rect.left) / w), y: clamp((event.clientY - rect.top) / h) },
      rect: { left: rect.left + (window.pageXOffset || 0), top: rect.top + (window.pageYOffset || 0), width: rect.width, height: rect.height }
    });
  }
  function onBlocked(event) {
    if (mode === 'off' || fromHost(event)) return;
    if (isEditingTarget(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === 'click') onPick(event);
    else if (event.type === 'dblclick' && mode === 'edit') {
      var element = event.target;
      if (element && element.nodeType === 1 && canInline(element)) {
        select(element);
        startInline(element);
      }
    }
  }
  ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'auxclick', 'contextmenu', 'submit']
    .forEach(function (name) { window.addEventListener(name, onBlocked, true); });
  window.addEventListener('mouseover', onHover, true);
  window.addEventListener('mouseout', function () { if (mode !== 'off') hideBox(); }, true);
  window.addEventListener('keydown', function (event) {
    if (editing) {
      if (event.key === 'Escape') {
        if (event.preventDefault) event.preventDefault();
        finishInline(false);
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        if (event.preventDefault) event.preventDefault();
        finishInline(true);
        return;
      }
      return;
    }
    if (event.key === 'Escape' && mode !== 'off') post({ type: 'escape' });
  }, true);
  window.addEventListener('focusout', function (event) {
    if (editing && event.target === editing) finishInline(true);
  }, true);
  window.addEventListener('scroll', schedule, true);
  window.addEventListener('resize', schedule, false);
  window.setInterval(function () { ticks++; schedule(); }, 800);

  function cssName(key) {
    return '--tweak-' + key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/_/g, '-').toLowerCase();
  }
  function applyTweaks(values) {
    if (!values || typeof values !== 'object') return;
    var out = {};
    var count = 0;
    for (var key in values) {
      if (!Object.prototype.hasOwnProperty.call(values, key)) continue;
      if (++count > 64) break;
      if (!NAME.test(key)) continue;
      var value = values[key];
      var ok = (typeof value === 'string' && value.length <= 400) ||
        (typeof value === 'number' && isFinite(value)) || typeof value === 'boolean';
      if (!ok) continue;
      out[key] = value;
      document.documentElement.style.setProperty(cssName(key), typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
    }
    try { window.dispatchEvent(new CustomEvent('amble-tweaks', { detail: out })); } catch (error) { /* no CustomEvent */ }
  }

  function readPins(list) {
    var next = [];
    if (!Array.isArray(list)) return next;
    for (var i = 0; i < list.length && next.length < 200; i++) {
      var item = list[i];
      if (!item || typeof item !== 'object') continue;
      var point = item.point || {};
      if (typeof item.id !== 'string' || !PIN_ID.test(item.id)) continue;
      if (typeof item.selector !== 'string' || !item.selector || item.selector.length > 2000) continue;
      if (typeof item.tag !== 'string' || !TAG.test(item.tag)) continue;
      if (typeof item.number !== 'number' || !isFinite(item.number)) continue;
      next.push({
        id: item.id,
        number: Math.max(1, Math.min(100000, Math.floor(item.number))),
        selector: item.selector,
        tag: item.tag,
        snippet: typeof item.snippet === 'string' ? item.snippet.slice(0, 200) : '',
        x: typeof point.x === 'number' && isFinite(point.x) ? clamp(point.x) : 0.5,
        y: typeof point.y === 'number' && isFinite(point.y) ? clamp(point.y) : 0.5,
        resolved: item.resolved === true
      });
    }
    return next;
  }

  window.addEventListener('message', function (event) {
    if (event.source !== owner) return;
    var data = event.data;
    if (!data || data.ambleDesign !== 1 || data.nonce !== NONCE) return;
    if (data.type === 'mode') {
      mode = data.mode === 'comment' ? 'comment' : data.mode === 'edit' ? 'edit' : 'off';
      setCursor(mode !== 'off');
      if (mode === 'off') {
        finishInline(false);
        clearSelection();
        hideBox();
      }
    } else if (data.type === 'inspect') {
      if (typeof data.selector !== 'string' || !data.selector || data.selector.length > 2000) return;
      var found = null;
      try { found = document.querySelector(data.selector); } catch (error) { found = null; }
      if (found && found.nodeType === 1) post(editInfo(found));
      else post({ type: 'edit-gone', selector: data.selector });
    } else if (data.type === 'inline-edit') {
      if (typeof data.selector !== 'string' || !data.selector || data.selector.length > 2000) return;
      var inlineTarget = null;
      try { inlineTarget = document.querySelector(data.selector); } catch (error) { inlineTarget = null; }
      if (!inlineTarget || inlineTarget.nodeType !== 1) {
        post({ type: 'edit-gone', selector: data.selector });
        return;
      }
      select(inlineTarget);
      startInline(inlineTarget);
    } else if (data.type === 'pins') {
      pins = readPins(data.pins);
      located = Object.create(null);
      missingKey = null;
      if (typeof data.label === 'string' && data.label.length <= 60) pinLabel = data.label;
      if (data.colors && typeof data.colors === 'object') {
        if (typeof data.colors.accent === 'string' && COLOR.test(data.colors.accent)) colors.accent = data.colors.accent;
        if (typeof data.colors.text === 'string' && COLOR.test(data.colors.text)) colors.text = data.colors.text;
        applyColors();
      }
      render();
    } else if (data.type === 'focus') {
      focusId = typeof data.id === 'string' && PIN_ID.test(data.id) ? data.id : null;
      render();
      var focused = null;
      for (var i = 0; i < pins.length; i++) if (pins[i].id === focusId) focused = locate(pins[i]);
      if (focused && focused.scrollIntoView) {
        try { focused.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (error) { /* ignore */ }
      }
    } else if (data.type === 'tweaks') {
      applyTweaks(data.values);
    }
  }, false);

  function ready() { post({ type: 'ready' }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();`;

/** The injected script. It is the same text for every frame; the nonce arrives in the script tag's `data-amble-nonce`. */
export function overlayRuntimeSource(): string {
  return OVERLAY_RUNTIME_SOURCE;
}
