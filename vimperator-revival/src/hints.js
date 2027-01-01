// 段階3: ヒントモード（f / F）
(function (global) {
  'use strict';
  var VR = global.VimperatorRevival;
  var config = VR.config, modes = VR.modes;

  var SELECTOR = 'a[href], button, input:not([type="hidden"]), textarea, select, ' +
    'summary, [role="button"], [role="link"], [onclick], [tabindex]';
  var active = null; // {items:[{el,label,node}], typed:'', newTab:bool, container}

  function isVisible(el) {
    var r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    if (r.bottom < 0 || r.top > global.innerHeight || r.right < 0 || r.left > global.innerWidth) return false;
    var style = global.getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
  }

  function start(newTab) {
    stop();
    var els = Array.prototype.slice.call(document.querySelectorAll(SELECTOR)).filter(isVisible);
    if (!els.length) return;
    var labels = VR.keys.generateHintLabels(config.hintchars, els.length);
    var container = document.createElement('div');
    container.id = 'vimperator-revival-hints';
    container.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;';
    var items = els.map(function (el, i) {
      var r = el.getBoundingClientRect();
      var node = document.createElement('span');
      node.textContent = labels[i];
      node.style.cssText = config.hintStyle +
        'position:absolute;left:' + Math.max(0, r.left) + 'px;top:' + Math.max(0, r.top) + 'px;';
      container.appendChild(node);
      return { el: el, label: labels[i], node: node };
    });
    document.body.appendChild(container);
    active = { items: items, typed: '', newTab: !!newTab, container: container };
    modes.setMode(modes.MODES.HINTS);
  }

  function stop() {
    if (active && active.container) active.container.remove();
    active = null;
    if (modes.getMode() === modes.MODES.HINTS) modes.setMode(modes.MODES.NORMAL);
  }

  function activate(item) {
    var el = item.el, newTab = active.newTab;
    stop();
    var tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) {
      el.focus();
      return;
    }
    if (newTab && tag === 'A' && el.href) {
      VR.send('open-url', { url: el.href, newTab: true });
      return;
    }
    el.focus && el.focus();
    el.click();
  }

  modes.registerHandler(modes.MODES.HINTS, function (event) {
    if (!active) return false;
    event.preventDefault(); event.stopImmediatePropagation();
    if (event.key === 'Escape') { stop(); return true; }
    if (event.key === 'Backspace') {
      active.typed = active.typed.slice(0, -1);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
      active.typed += event.key.toLowerCase();
    } else {
      return true;
    }
    var matches = active.items.filter(function (it) {
      return it.label.indexOf(active.typed) === 0;
    });
    if (!matches.length) { stop(); return true; }
    if (matches.length === 1 && matches[0].label === active.typed) { activate(matches[0]); return true; }
    active.items.forEach(function (it) {
      it.node.style.display = it.label.indexOf(active.typed) === 0 ? '' : 'none';
    });
    return true;
  });

  VR.hints = { start: start, stop: stop };
})(window);
