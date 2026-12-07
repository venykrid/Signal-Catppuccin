/* ==========================================================================
 * Signal Catppuccin — Native Chat Color Picker Presets & Theme Info
 * Author: venykrid
 * Repo:   https://github.com/venykrid/signal-catppuccin
 * Injects curated Catppuccin solid & gradient presets into Signal Desktop's
 * built-in Chat Color Picker and saves/selects them via Signal's native
 * custom chat color handlers (persisted & synced across devices).
 * ========================================================================== */
(() => {
  'use strict';

  if (window.__signalCatppuccinLoaded) return;
  window.__signalCatppuccinLoaded = true;

  const PRESETS = [
    // High-contrast Catppuccin Solids
    { name: 'Catppuccin Teal', solid: '#179299' },
    { name: 'Mocha Deep Teal', solid: '#1f6a68' },
    { name: 'Catppuccin Sapphire', solid: '#209fb5' },
    { name: 'Catppuccin Blue', solid: '#1e66f5' },
    { name: 'Catppuccin Lavender', solid: '#7287fd' },
    { name: 'Catppuccin Mauve', solid: '#8839ef' },
    { name: 'Catppuccin Green', solid: '#328221' },
    { name: 'Catppuccin Peach', solid: '#c54f09' },
    { name: 'Catppuccin Maroon', solid: '#b82a4e' },
    // Curated Catppuccin Gradients
    { name: 'Lagoon Teal (Gradient)', gradient: { start: '#179299', end: '#209fb5', deg: 135 } },
    { name: 'Mocha Tide (Gradient)', gradient: { start: '#1f6a68', end: '#255c78', deg: 135 } },
    { name: 'Twilight Mauve (Gradient)', gradient: { start: '#8839ef', end: '#7287fd', deg: 135 } },
    { name: 'Berry Pink (Gradient)', gradient: { start: '#8839ef', end: '#c94a8d', deg: 135 } },
    { name: 'Sunset Peach (Gradient)', gradient: { start: '#c54f09', end: '#be2b55', deg: 135 } },
    { name: 'Aurora Forest (Gradient)', gradient: { start: '#2d7a47', end: '#179299', deg: 135 } },
  ];

  function hexToArgbUint32(hex) {
    return ((0xff << 24) >>> 0) + parseInt(hex.slice(1), 16);
  }

  function toSignalColor(preset) {
    if (preset.solid) {
      return { solid: hexToArgbUint32(preset.solid) };
    }
    const { start, end, deg } = preset.gradient;
    return {
      gradient: {
        start: hexToArgbUint32(start),
        end: hexToArgbUint32(end),
        angle: (270 - deg + 360) % 360,
      },
    };
  }

  function toCssBackground(preset) {
    if (preset.solid) {
      return preset.solid;
    }
    const { start, end, deg } = preset.gradient;
    return `linear-gradient(${deg}deg, ${start}, ${end})`;
  }

  function colorsEqual(a, b) {
    if (!a || !b) return false;
    if (a.solid != null && b.solid != null) {
      return (a.solid >>> 0) === (b.solid >>> 0);
    }
    if (a.gradient && b.gradient) {
      return (
        (a.gradient.start >>> 0) === (b.gradient.start >>> 0) &&
        (a.gradient.end >>> 0) === (b.gradient.end >>> 0) &&
        ((a.gradient.angle % 360) + 360) % 360 === ((b.gradient.angle % 360) + 360) % 360
      );
    }
    return false;
  }

  function findPickerProps(node) {
    const fiberKey = Object.keys(node).find(
      (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
    );
    if (!fiberKey) return null;

    let fiber = node[fiberKey];
    let depth = 0;
    while (fiber && depth < 40) {
      const props = fiber.memoizedProps;
      if (
        props &&
        typeof props.onAddCustomChatColor === 'function' &&
        Array.isArray(props.customChatColors)
      ) {
        return props;
      }
      fiber = fiber.return;
      depth += 1;
    }
    return null;
  }

  function applyPreset(bubblesEl, preset) {
    const props = findPickerProps(bubblesEl);
    if (!props) return;

    const signalColor = toSignalColor(preset);
    const existing = props.customChatColors.find((item) => colorsEqual(item.color, signalColor));

    if (existing) {
      const selection = { customChatColorId: existing.id };
      if (props.conversationId && typeof props.onSelectBubbleColor === 'function') {
        props.onSelectBubbleColor({ conversationId: props.conversationId, bubbleColor: selection });
      } else if (typeof props.onChangeGlobalDefaultBubbleColor === 'function') {
        props.onChangeGlobalDefaultBubbleColor(selection);
      }
      return;
    }

    props.onAddCustomChatColor(signalColor, props.conversationId);
  }

  function syncSelectionState(bubblesEl, gridEl) {
    const props = findPickerProps(bubblesEl);
    if (!props) return;

    // Hide Catppuccin presets from Signal's generic custom colors grid so they
    // appear cleanly abstracted under the Catppuccin Presets section only.
    const presetCustomIds = new Set();
    props.customChatColors.forEach((item) => {
      if (PRESETS.some((preset) => colorsEqual(item.color, toSignalColor(preset)))) {
        presetCustomIds.add(String(item.id));
      }
    });

    bubblesEl.querySelectorAll('.ChatColorPicker__bubble[role="option"]').forEach((btn) => {
      const id = btn.getAttribute('aria-label');
      btn.classList.toggle('ctp-preset-hidden', Boolean(id && presetCustomIds.has(id)));
    });

    const selectedId = props.selectedBubbleColor?.customChatColorId;
    const selectedCustom = selectedId
      ? props.customChatColors.find((item) => item.id === selectedId)
      : null;

    const buttons = gridEl.querySelectorAll('.ctp-chat-presets__swatch');
    buttons.forEach((btn, idx) => {
      const preset = PRESETS[idx];
      if (!preset) return;
      const isSelected = Boolean(
        selectedCustom && colorsEqual(selectedCustom.color, toSignalColor(preset))
      );
      btn.classList.toggle('ctp-chat-presets__swatch--selected', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
    });
  }

  function injectCatppuccinPresets(bubblesEl) {
    const hostCard = bubblesEl.parentElement;
    if (!hostCard) return;

    let section = hostCard.querySelector(':scope > .ctp-chat-presets');
    if (section) {
      const grid = section.querySelector('.ctp-chat-presets__grid');
      if (grid) syncSelectionState(bubblesEl, grid);
      return;
    }

    section = document.createElement('div');
    section.className = 'ctp-chat-presets';

    const header = document.createElement('div');
    header.className = 'ctp-chat-presets__header';

    const title = document.createElement('span');
    title.className = 'ctp-chat-presets__title';
    title.textContent = 'Catppuccin Presets';

    const badge = document.createElement('span');
    badge.className = 'ctp-chat-presets__badge';
    badge.textContent = 'Solids & Gradients';

    header.append(title, badge);

    const grid = document.createElement('div');
    grid.className = 'ctp-chat-presets__grid';
    grid.setAttribute('role', 'listbox');
    grid.setAttribute('aria-label', 'Catppuccin Chat Color Presets');

    PRESETS.forEach((preset) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-label', preset.name);
      btn.setAttribute('aria-selected', 'false');
      btn.title = preset.name;
      btn.className = 'ctp-chat-presets__swatch';
      btn.style.setProperty('--ctp-swatch-bg', toCssBackground(preset));
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        applyPreset(bubblesEl, preset);
      });
      grid.appendChild(btn);
    });

    section.append(header, grid);
    hostCard.appendChild(section);
    syncSelectionState(bubblesEl, grid);
  }

  function injectSettingsNote(scrollAreaEl) {
    if (scrollAreaEl.querySelector(':scope > .ctp-settings-note')) return;

    const card = document.createElement('div');
    card.className = 'ctp-settings-note';

    const header = document.createElement('div');
    header.className = 'ctp-settings-note__header';

    const dot = document.createElement('span');
    dot.className = 'ctp-settings-note__dot';

    const title = document.createElement('span');
    title.className = 'ctp-settings-note__title';
    title.textContent = 'Signal Catppuccin';

    const tag = document.createElement('span');
    tag.className = 'ctp-settings-note__tag';
    tag.textContent = 'Latte / Mocha';

    header.append(dot, title, tag);

    const body = document.createElement('p');
    body.className = 'ctp-settings-note__body';
    body.textContent =
      'Custom Catppuccin theme active — syncs automatically with your system light/dark mode. Catppuccin chat bubble presets are available under Appearance \u2192 Chat Color.';

    const footer = document.createElement('div');
    footer.className = 'ctp-settings-note__footer';

    const prefix = document.createElement('span');
    prefix.textContent = 'Created by';

    const link = document.createElement('a');
    link.className = 'ctp-settings-note__link';
    link.href = 'https://github.com/venykrid/signal-catppuccin';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = 'github.com/venykrid/signal-catppuccin';
    link.textContent = 'venykrid';

    // GNOME external-link-symbolic icon
    const svgNS = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(svgNS, 'svg');
    icon.setAttribute('class', 'ctp-settings-note__ext-icon');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('aria-hidden', 'true');

    const box = document.createElementNS(svgNS, 'path');
    box.setAttribute('d', 'M13 9.5V12.5C13 13.3284 12.3284 14 11.5 14H3.5C2.67157 14 2 13.3284 2 12.5V4.5C2 3.67157 2.67157 3 3.5 3H6.5');
    box.setAttribute('stroke', 'currentColor');
    box.setAttribute('stroke-width', '1.6');
    box.setAttribute('stroke-linecap', 'round');

    const arrow = document.createElementNS(svgNS, 'path');
    arrow.setAttribute('d', 'M9.5 2H14V6.5M14 2L7.5 8.5');
    arrow.setAttribute('stroke', 'currentColor');
    arrow.setAttribute('stroke-width', '1.6');
    arrow.setAttribute('stroke-linecap', 'round');
    arrow.setAttribute('stroke-linejoin', 'round');

    icon.append(box, arrow);
    link.appendChild(icon);

    footer.append(prefix, link);
    card.append(header, body, footer);
    scrollAreaEl.appendChild(card);
  }

  let lastSettingsKey = null;

  function animateSettingsPageIfChanged() {
    const pane = document.querySelector('.Preferences__settings-pane');
    if (!pane) {
      lastSettingsKey = null;
      return;
    }

    const headerTitle =
      document.querySelector('.Preferences__title--header')?.textContent?.trim() || '';
    const firstChildClass = pane.firstElementChild?.className || '';
    const key = `${headerTitle}::${firstChildClass}`;

    if (key !== lastSettingsKey) {
      lastSettingsKey = key;
      pane.classList.remove('ctp-settings-animate');
      void pane.offsetWidth;
      pane.classList.add('ctp-settings-animate');
    }
  }

  function scan() {
    try {
      document.querySelectorAll('.ChatColorPicker__bubbles').forEach((el) => {
        injectCatppuccinPresets(el);
      });
      document.querySelectorAll('.Preferences__scroll-area').forEach((el) => {
        injectSettingsNote(el);
      });
      animateSettingsPageIfChanged();
    } catch (_err) {
      // Never allow theme UI hooks to disrupt Signal's UI loop.
    }
  }

  let scanScheduled = false;

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    const raf =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (fn) => setTimeout(fn, 16);
    raf(() => {
      scanScheduled = false;
      scan();
    });
  }

  const observer = new MutationObserver(() => {
    scheduleScan();
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
    scan();
  } else {
    window.addEventListener('DOMContentLoaded', () => {
      observer.observe(document.body, { childList: true, subtree: true });
      scan();
    });
  }
})();
