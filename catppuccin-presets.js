/* ==========================================================================
 * Antenna for Signal — Chat Color Presets, Backgrounds & Desktop Mod
 * Author: venykrid
 * Repo:   https://github.com/venykrid/antenna-for-signal
 * Injects curated Catppuccin solid & gradient presets into Signal Desktop's
 * built-in Chat Color Picker (saving/selecting via Signal's native custom chat
 * color handlers), plus chat backgrounds, theme customization, and UI mods.
 * ========================================================================== */
(() => {
  'use strict';

  if (window.__antennaForSignalLoaded) return;
  window.__antennaForSignalLoaded = true;

  function readStorageWithMigration(newKey, legacyKey) {
    const current = window.localStorage.getItem(newKey);
    if (current !== null) return current;
    const legacy = window.localStorage.getItem(legacyKey);
    if (legacy !== null) {
      window.localStorage.setItem(newKey, legacy);
    }
    return legacy;
  }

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

  /* ------------------------------------------------------------------------
   * Catppuccin Chat Backgrounds (Global + Per-Chat, Blurred Behind Sidebar)
   * ------------------------------------------------------------------------ */
  const BG_STORAGE_KEY = 'antenna-for-signal-bg-v1';
  const LEGACY_BG_STORAGE_KEY = 'signal-catppuccin-bg-v1';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const BG_PRESETS = [
    { id: 'none', name: 'None' },
    { id: 'waves', name: 'Signal Waves' },
    { id: 'cats', name: 'Catppuccin Cats' },
    { id: 'aurora', name: 'Aurora' },
    { id: 'topo', name: 'Topographic' },
    { id: 'dots', name: 'Dot Matrix' },
    { id: 'stars', name: 'Starlight' },
    { id: 'custom', name: 'Custom Image' },
  ];

  const BG_INTENSITIES = [
    { id: 'subtle', label: 'Subtle' },
    { id: 'medium', label: 'Medium' },
    { id: 'bold', label: 'Bold' },
  ];

  const VALID_BG_IDS = new Set(BG_PRESETS.map((p) => p.id));
  const VALID_INTENSITIES = new Set(BG_INTENSITIES.map((i) => i.id));

  function sanitizeBgEntry(raw) {
    const preset = raw && VALID_BG_IDS.has(raw.preset) ? raw.preset : 'none';
    const intensity = raw && VALID_INTENSITIES.has(raw.intensity) ? raw.intensity : 'medium';
    const customImage =
      raw && typeof raw.customImage === 'string' && raw.customImage.startsWith('data:image/')
        ? raw.customImage
        : null;
    return { preset, intensity, customImage };
  }

  function loadBgConfig() {
    const fallback = {
      global: { preset: 'none', intensity: 'medium', customImage: null },
      perChat: {},
    };
    try {
      const raw = readStorageWithMigration(BG_STORAGE_KEY, LEGACY_BG_STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      const out = {
        global: sanitizeBgEntry(parsed?.global),
        perChat: {},
      };
      if (parsed && parsed.perChat && typeof parsed.perChat === 'object') {
        Object.keys(parsed.perChat).forEach((convId) => {
          out.perChat[convId] = sanitizeBgEntry(parsed.perChat[convId]);
        });
      }
      return out;
    } catch (_err) {
      return fallback;
    }
  }

  function saveBgConfig(cfg) {
    try {
      window.localStorage.setItem(BG_STORAGE_KEY, JSON.stringify(cfg));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function getResolvedBg(cfg, conversationId) {
    if (conversationId && cfg.perChat[conversationId]) {
      return { ...cfg.perChat[conversationId], isOverride: true };
    }
    return { ...cfg.global, isOverride: false };
  }

  function bgSignature(entry) {
    const imgSig = entry.customImage
      ? `${entry.customImage.length}:${entry.customImage.slice(-24)}`
      : '';
    return `${entry.preset}|${entry.intensity}|${imgSig}`;
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        el.setAttribute(k, String(attrs[k]));
      });
    }
    return el;
  }

  function createSvgBg(preset, scopeId, isThumb) {
    const svg = svgEl('svg', {
      xmlns: SVG_NS,
      width: '100%',
      height: '100%',
      fill: 'none',
      class: `ctp-bg-svg ctp-bg-svg--${preset}`,
      'aria-hidden': 'true',
    });

    const defs = svgEl('defs');
    const safeScope = String(scopeId).replace(/[^a-zA-Z0-9_-]/g, '_');

    if (preset === 'waves') {
      const groupId = `ctp-wave-crest-${safeScope}`;
      const patId = `ctp-wave-pat-${safeScope}`;
      const crest = svgEl('g', {
        id: groupId,
        fill: 'transparent',
        'stroke-width': '1.5',
        'stroke-linecap': 'round',
      });
      [
        'M0 61C51 61 51 41 100 41C150 41 150 61 200 61',
        'M75 47.0673C81.6262 48.2611 89.3895 49 99 49C109.098 49 117.157 48.1842 124 46.8821',
        'M0 53C51 53 51 33 100 33C150 33 150 53 200 53',
        'M63 52.141C72.0533 54.9394 82.9509 57 99 57C115.644 57 126.748 54.7837 136 51.8267',
        'M0 45C51 45 51 25 100 25C150 25 150 45 200 45',
        'M199 45C199.336 45 199.669 45.0009 200 45.0027M53 56.588C64.2979 61.0062 76.6567 65 99 65C122.336 65 134.78 60.6435 146.5 55.997',
        'M0 37C51 37 51 17 100 17C150 17 150 37 200 37',
        'M41 59.8929C56.7966 65.6766 68.7441 73 99 73C129.945 73 141.738 65.3391 158.086 59.5',
        'M0 29C51 29 51 9 100 9C150 9 150 29 200 29',
        'M199 61C199.336 61 199.669 61.0009 200 61.0027M28 63.9626C51.9454 69.5302 61.1355 81 99 81C137.947 81 146.557 68.8652 172.091 63.5',
        'M0 21C51 21 51 1 100 1C150 1 150 21 200 21',
      ].forEach((d) => crest.appendChild(svgEl('path', { d })));
      defs.appendChild(crest);

      const pat = svgEl('pattern', {
        id: patId,
        width: '200',
        height: '135',
        patternUnits: 'userSpaceOnUse',
        patternTransform: isThumb ? 'scale(0.42) rotate(-45)' : 'rotate(-45)',
      });
      if (!isThumb) pat.dataset.ctpBaseTransform = 'rotate(-45)';
      [
        [0, 0],
        [100, 67.5],
        [100, -67.5],
        [-100, 67.5],
        [-100, -67.5],
      ].forEach(([x, y]) => pat.appendChild(svgEl('use', { href: `#${groupId}`, x, y })));
      defs.appendChild(pat);
      svg.append(defs, svgEl('rect', { width: '100%', height: '100%', fill: `url(#${patId})` }));
      return svg;
    }

    if (preset === 'cats') {
      const patId = `ctp-cats-pat-${safeScope}`;
      const pat = svgEl('pattern', {
        id: patId,
        width: '260',
        height: '260',
        patternUnits: 'userSpaceOnUse',
      });
      if (isThumb) {
        pat.setAttribute('patternTransform', 'scale(0.36)');
      } else {
        pat.dataset.ctpBaseTransform = '';
      }

      const strokeAttrs = {
        class: 'ctp-cat-ink',
        fill: 'none',
        'stroke-width': '2.1',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      };

      // 1. Big Round Cat Face (top-left)
      const face = svgEl('g', { ...strokeAttrs, transform: 'rotate(-10 50 48)' });
      face.append(
        svgEl('path', {
          d: 'M28 45 L25 22 L42 33 Q50 31 58 33 L75 22 L72 45 C75 58 67 71 50 71 C33 71 25 58 28 45 Z',
        }),
        svgEl('circle', { class: 'ctp-cat-dot', cx: '41', cy: '49', r: '1.7' }),
        svgEl('circle', { class: 'ctp-cat-dot', cx: '59', cy: '49', r: '1.7' }),
        svgEl('path', { d: 'M43 58 Q46.5 62 50 57 Q53.5 62 57 58' }),
        svgEl('path', { d: 'M18 50 L29 52 M18 57 L29 57 M82 50 L71 52 M82 57 L71 57' })
      );

      // 2. Toy Fish (top-center pocket)
      const fish = svgEl('g', { ...strokeAttrs, transform: 'rotate(-16 126 36)' });
      fish.append(
        svgEl('path', {
          d: 'M105 36 C113 24 128 24 137 36 C128 48 113 48 105 36 Z M137 36 L147 28 L147 44 Z',
        }),
        svgEl('circle', { class: 'ctp-cat-dot', cx: '115', cy: '34', r: '1.4' })
      );

      // 3. Big Curled Sleeping Cat (top-right)
      const sleeping = svgEl('g', { ...strokeAttrs, transform: 'rotate(7 200 48)' });
      sleeping.append(
        svgEl('path', {
          d: 'M167 50 C165 30 185 20 206 23 C226 26 235 40 229 55 C222 67 183 68 167 50 Z',
        }),
        svgEl('path', { d: 'M172 34 L170 20 L182 27 M187 24 L194 16 L199 24' }),
        svgEl('path', { d: 'M177 41 Q181 44 185 41 M190 40 Q194 43 198 40' }),
        svgEl('path', { d: 'M225 56 C237 64 218 75 196 71' })
      );

      // 4. Yarn Ball + Trailing Thread (left-mid)
      const yarn = svgEl('g', strokeAttrs);
      yarn.append(
        svgEl('circle', { cx: '44', cy: '130', r: '18' }),
        svgEl('path', {
          d: 'M30 119 C38 124 50 124 58 119 M27 131 C38 127 50 135 61 130 M35 145 C42 134 50 124 52 113 M57 142 C66 150 72 146 77 153',
        })
      );

      // 5. Big Playful Stretching Cat (center hero)
      const stretch = svgEl('g', { ...strokeAttrs, transform: 'rotate(-5 132 124)' });
      stretch.append(
        svgEl('path', {
          d: 'M88 145 L104 145 C106 135 113 125 124 114 C136 102 152 104 159 124 L164 146 L172 146',
        }),
        svgEl('path', {
          d: 'M97 132 C94 123 99 114 108 114 L110 105 L117 112 L123 106 L124 114',
        }),
        svgEl('path', { d: 'M158 118 C170 106 174 96 165 92' }),
        svgEl('circle', { class: 'ctp-cat-dot', cx: '107', cy: '122', r: '1.4' })
      );

      // 6. Sitting Back-View Cat (right-mid)
      const sitting = svgEl('g', { ...strokeAttrs, transform: 'rotate(6 216 130)' });
      sitting.append(
        svgEl('path', {
          d: 'M203 116 L201 100 L211 108 Q216 106.5 221 108 L231 100 L229 116 C238 127 239 152 229 159 L203 159 C193 152 194 127 203 116 Z',
        }),
        svgEl('path', { d: 'M230 156 C244 156 248 139 239 130' })
      );

      // 7. Big Plump Cat Paw (bottom-left) + Mini Paw Accent (center-left gap)
      function makePaw(cx, cy, angle, scaleVal) {
        const g = svgEl('g', {
          ...strokeAttrs,
          transform: `translate(${cx} ${cy}) rotate(${angle}) scale(${scaleVal})`,
        });
        g.append(
          svgEl('path', {
            d: 'M-11 7 C-14 -3 -6 -8 0 -8 C6 -8 14 -3 11 7 C8 13 3 10 0 10 C-3 10 -8 13 -11 7 Z',
          }),
          svgEl('ellipse', { cx: '-13', cy: '-9', rx: '3.6', ry: '5' }),
          svgEl('ellipse', { cx: '-4.5', cy: '-16', rx: '3.6', ry: '5.2' }),
          svgEl('ellipse', { cx: '4.5', cy: '-16', rx: '3.6', ry: '5.2' }),
          svgEl('ellipse', { cx: '13', cy: '-9', rx: '3.6', ry: '5' })
        );
        return g;
      }

      // 8. Cat in a Coffee Cup ("Catppuccin", bottom-center)
      const cup = svgEl('g', { ...strokeAttrs, transform: 'rotate(4 134 214)' });
      cup.append(
        svgEl('path', {
          d: 'M111 206 L157 206 L153 233 C151 240 117 240 115 233 Z',
        }),
        svgEl('path', { d: 'M156 212 C167 212 167 227 154 227' }),
        svgEl('path', {
          d: 'M118 206 C118 197 120 192 122 190 L121 180 L130 187 Q134 186 138 187 L147 180 L146 190 C148 192 150 197 150 206',
        }),
        svgEl('circle', { class: 'ctp-cat-dot', cx: '129', cy: '197', r: '1.5' }),
        svgEl('circle', { class: 'ctp-cat-dot', cx: '139', cy: '197', r: '1.5' }),
        svgEl('path', { d: 'M131 201 Q134 204 137 201' })
      );

      // 9. Cat Toy Mouse (bottom-right)
      const mouse = svgEl('g', { ...strokeAttrs, transform: 'rotate(-12 212 212)' });
      mouse.append(
        svgEl('path', {
          d: 'M192 216 C192 203 207 200 221 206 C227 209 229 216 223 220 C212 224 192 224 192 216 Z',
        }),
        svgEl('path', { d: 'M213 203 C211 196 220 195 220 203' }),
        svgEl('circle', { class: 'ctp-cat-dot', cx: '220', cy: '211', r: '1.4' }),
        svgEl('path', { d: 'M192 215 C182 214 180 205 174 208' })
      );

      // 10. Interlocking Hearts in Remaining Gaps
      const hearts = svgEl('g', strokeAttrs);
      hearts.append(
        svgEl('path', {
          d: 'M86 84 C86 80 80 80 80 84 C80 88 86 93 86 93 C86 93 92 88 92 84 C92 80 86 80 86 84 Z',
        }),
        svgEl('path', {
          d: 'M180 172 C180 168 174 168 174 172 C174 176 180 181 180 181 C180 181 186 176 186 172 C186 168 180 168 180 172 Z',
        })
      );

      pat.append(
        face,
        fish,
        sleeping,
        yarn,
        stretch,
        sitting,
        makePaw(48, 212, -15, 1.1),
        makePaw(90, 178, 22, 0.56),
        cup,
        mouse,
        hearts
      );
      defs.appendChild(pat);
      svg.append(defs, svgEl('rect', { width: '100%', height: '100%', fill: `url(#${patId})` }));
      return svg;
    }

    if (preset === 'topo') {
      const patId = `ctp-topo-pat-${safeScope}`;
      const pat = svgEl('pattern', {
        id: patId,
        width: '240',
        height: '240',
        patternUnits: 'userSpaceOnUse',
      });
      if (isThumb) {
        pat.setAttribute('patternTransform', 'scale(0.42)');
      } else {
        pat.dataset.ctpBaseTransform = '';
      }
      const g = svgEl('g', { fill: 'none', 'stroke-width': '1.35', 'stroke-linecap': 'round' });
      [
        'M0 52 C44 26 88 76 136 52 C180 30 212 68 240 52',
        'M0 108 C52 78 96 132 148 104 C188 82 214 118 240 108',
        'M0 174 C48 148 100 198 154 170 C196 148 218 186 240 174',
        'M0 226 C50 202 98 242 152 218 C194 200 216 236 240 226',
        'M44 58 C66 40 94 42 104 64 C112 84 82 102 58 94 C34 86 28 70 44 58 Z',
        'M56 64 C68 56 84 58 88 70 C92 80 76 86 64 82 C52 78 48 70 56 64 Z',
        'M154 128 C178 112 208 118 214 144 C220 168 190 184 164 174 C140 164 138 140 154 128 Z',
        'M168 138 C182 128 198 134 200 148 C202 160 186 168 172 162 C160 156 158 144 168 138 Z',
      ].forEach((d) => g.appendChild(svgEl('path', { d })));
      pat.appendChild(g);
      defs.appendChild(pat);
      svg.append(defs, svgEl('rect', { width: '100%', height: '100%', fill: `url(#${patId})` }));
      return svg;
    }

    if (preset === 'dots') {
      const patId = `ctp-dots-pat-${safeScope}`;
      const pat = svgEl('pattern', {
        id: patId,
        width: '28',
        height: '28',
        patternUnits: 'userSpaceOnUse',
      });
      if (isThumb) {
        pat.setAttribute('patternTransform', 'scale(0.65)');
      } else {
        pat.dataset.ctpBaseTransform = '';
      }
      pat.append(
        svgEl('circle', { class: 'ctp-dot-base', cx: '7', cy: '7', r: '1.35', 'fill-opacity': '0.55' }),
        svgEl('circle', { class: 'ctp-dot-accent', cx: '21', cy: '21', r: '1.15', 'fill-opacity': '0.42' })
      );
      defs.appendChild(pat);
      svg.append(defs, svgEl('rect', { width: '100%', height: '100%', fill: `url(#${patId})` }));
      return svg;
    }

    // Starlight ('stars')
    const patId = `ctp-stars-pat-${safeScope}`;
    const pat = svgEl('pattern', {
      id: patId,
      width: '240',
      height: '240',
      patternUnits: 'userSpaceOnUse',
    });
    if (isThumb) {
      pat.setAttribute('patternTransform', 'scale(0.42)');
    } else {
      pat.dataset.ctpBaseTransform = '';
    }
    pat.append(
      svgEl('path', {
        class: 'ctp-star-line',
        'stroke-width': '1.05',
        'stroke-dasharray': '3 4',
        opacity: '0.65',
        d: 'M42 48 L88 76 L132 42 L176 82 M64 176 L112 146 L168 172 L204 134',
      }),
      svgEl('path', {
        class: 'ctp-star-accent',
        'stroke-width': '1.2',
        'fill-opacity': '0.28',
        d: 'M42 40 Q42 48 50 48 Q42 48 42 56 Q42 48 34 48 Q42 48 42 40 Z',
      }),
      svgEl('path', {
        class: 'ctp-star-accent',
        'stroke-width': '1.2',
        'fill-opacity': '0.28',
        d: 'M168 164 Q168 172 176 172 Q168 172 168 180 Q168 172 160 172 Q168 172 168 164 Z',
      }),
      svgEl('path', {
        class: 'ctp-star-line',
        'stroke-width': '1.4',
        fill: 'none',
        d: 'M192 34 A11 11 0 1 0 205 49 A8.5 8.5 0 1 1 192 34 Z',
      }),
      svgEl('circle', { class: 'ctp-star-accent', cx: '88', cy: '76', r: '1.8', 'fill-opacity': '0.75', stroke: 'none' }),
      svgEl('circle', { class: 'ctp-star-accent', cx: '132', cy: '42', r: '1.6', 'fill-opacity': '0.65', stroke: 'none' }),
      svgEl('circle', { class: 'ctp-star-accent', cx: '176', cy: '82', r: '1.8', 'fill-opacity': '0.75', stroke: 'none' }),
      svgEl('circle', { class: 'ctp-star-accent', cx: '64', cy: '176', r: '1.8', 'fill-opacity': '0.75', stroke: 'none' }),
      svgEl('circle', { class: 'ctp-star-accent', cx: '112', cy: '146', r: '2', 'fill-opacity': '0.8', stroke: 'none' }),
      svgEl('circle', { class: 'ctp-star-accent', cx: '204', cy: '134', r: '1.6', 'fill-opacity': '0.7', stroke: 'none' }),
      svgEl('circle', { class: 'ctp-star-accent', cx: '26', cy: '122', r: '1.2', 'fill-opacity': '0.45', stroke: 'none' }),
      svgEl('circle', { class: 'ctp-star-accent', cx: '140', cy: '104', r: '1.2', 'fill-opacity': '0.45', stroke: 'none' }),
      svgEl('circle', { class: 'ctp-star-accent', cx: '216', cy: '206', r: '1.3', 'fill-opacity': '0.5', stroke: 'none' })
    );
    defs.appendChild(pat);
    svg.append(defs, svgEl('rect', { width: '100%', height: '100%', fill: `url(#${patId})` }));
    return svg;
  }

  function createBgLayer(preset, customImage, scopeId, isThumb = false) {
    if (preset === 'aurora') {
      const div = document.createElement('div');
      div.className = 'ctp-bg-aurora';
      return div;
    }
    if (preset === 'custom') {
      if (customImage) {
        const div = document.createElement('div');
        div.className = 'ctp-bg-photo';
        div.style.backgroundImage = `url("${customImage}")`;
        return div;
      }
      const empty = document.createElement('div');
      empty.className = 'ctp-bg-tile__empty';
      empty.textContent = '\u2912';
      return empty;
    }
    if (preset === 'none') {
      const empty = document.createElement('div');
      empty.className = 'ctp-bg-tile__empty';
      empty.textContent = '\u2205';
      return empty;
    }
    return createSvgBg(preset, scopeId, isThumb);
  }

  function getActiveConversationId() {
    const convNode = document.querySelector('.Inbox__conversation-stack > [id^="conversation-"]');
    if (!convNode) return null;
    return convNode.id.slice('conversation-'.length) || null;
  }

  let lastBgSig = null;
  let bgCanvasGen = 0;
  let bgPreviewGen = 0;

  function crossfadeLayer(container, itemClass, exitingClass, contentNode, intensity) {
    container.querySelectorAll(`:scope > .${itemClass}:not(.${exitingClass})`).forEach((oldItem) => {
      oldItem.classList.add(exitingClass);
      setTimeout(() => {
        oldItem.remove();
      }, 380);
    });

    if (!contentNode) return;
    const item = document.createElement('div');
    item.className = itemClass;
    if (intensity) item.dataset.ctpBgIntensity = intensity;
    item.appendChild(contentNode);
    container.appendChild(item);
  }

  function syncActiveBackground() {
    if (!document.body) return;
    const navContainer = document.querySelector('.NavTabs__Container');
    if (!navContainer) return;

    const cfg = loadBgConfig();
    const convId = getActiveConversationId();
    const resolved = getResolvedBg(cfg, convId);
    const hasVisual =
      resolved.preset !== 'none' && !(resolved.preset === 'custom' && !resolved.customImage);
    const nextSig = hasVisual ? bgSignature(resolved) : 'none';

    let canvas = navContainer.querySelector(':scope > .ctp-bg-canvas');
    if (nextSig === lastBgSig && (!hasVisual || (canvas && navContainer.firstElementChild === canvas))) {
      return;
    }
    lastBgSig = nextSig;

    if (!hasVisual) {
      document.body.classList.remove('ctp-bg-active');
      document.body.removeAttribute('data-ctp-bg');
      document.body.removeAttribute('data-ctp-bg-intensity');
      if (canvas) {
        crossfadeLayer(canvas, 'ctp-bg-canvas__layer', 'ctp-bg-canvas__layer--exiting', null);
        setTimeout(() => {
          if (lastBgSig === 'none' && canvas.querySelectorAll(':scope > .ctp-bg-canvas__layer:not(.ctp-bg-canvas__layer--exiting)').length === 0) {
            canvas.remove();
          }
        }, 380);
      }
      return;
    }

    document.body.classList.add('ctp-bg-active');
    document.body.dataset.ctpBg = resolved.preset;
    document.body.dataset.ctpBgIntensity = resolved.intensity;

    if (!canvas) {
      canvas = document.createElement('div');
      canvas.className = 'ctp-bg-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      navContainer.prepend(canvas);
    } else if (navContainer.firstElementChild !== canvas) {
      navContainer.prepend(canvas);
    }

    bgCanvasGen += 1;
    const content = createBgLayer(resolved.preset, resolved.customImage, `app-${bgCanvasGen}`, false);
    crossfadeLayer(canvas, 'ctp-bg-canvas__layer', 'ctp-bg-canvas__layer--exiting', content, resolved.intensity);
    syncBgParallaxFromActiveScroller();
  }

  function readAndCompressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Unsupported image format.'));
        img.onload = () => {
          const maxDim = 1600;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(reader.result);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL('image/webp', 0.82);
          if (!out.startsWith('data:image/webp')) {
            out = canvas.toDataURL('image/jpeg', 0.84);
          }
          resolve(out);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function updateColorPickerPreview(bubblesEl, resolved) {
    const group = bubblesEl.closest('.axo-item-group');
    const previewCard = group?.previousElementSibling;
    if (!previewCard) return;

    const hasVisual =
      resolved.preset !== 'none' && !(resolved.preset === 'custom' && !resolved.customImage);
    let layer = previewCard.querySelector(':scope > .ctp-bg-preview-layer');

    if (!hasVisual) {
      previewCard.classList.remove('ctp-bg-preview-host');
      previewCard.removeAttribute('data-ctp-bg-intensity');
      if (layer && layer.dataset.ctpPreviewSig !== 'none') {
        layer.dataset.ctpPreviewSig = 'none';
        crossfadeLayer(layer, 'ctp-bg-preview-layer__item', 'ctp-bg-preview-layer__item--exiting', null);
        const targetLayer = layer;
        setTimeout(() => {
          if (targetLayer.dataset.ctpPreviewSig === 'none') targetLayer.remove();
        }, 380);
      }
      return;
    }

    previewCard.classList.add('ctp-bg-preview-host');
    previewCard.dataset.ctpBgIntensity = resolved.intensity;

    const sig = bgSignature(resolved);
    if (layer && layer.dataset.ctpPreviewSig === sig) return;

    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'ctp-bg-preview-layer';
      layer.setAttribute('aria-hidden', 'true');
      previewCard.prepend(layer);
    }
    layer.dataset.ctpPreviewSig = sig;
    bgPreviewGen += 1;
    const content = createBgLayer(resolved.preset, resolved.customImage, `preview-${bgPreviewGen}`, false);
    crossfadeLayer(
      layer,
      'ctp-bg-preview-layer__item',
      'ctp-bg-preview-layer__item--exiting',
      content,
      resolved.intensity
    );
  }

  let bgSectionCounter = 0;

  function syncBackgroundPickerUI(section, bubblesEl) {
    const props = findPickerProps(bubblesEl);
    const conversationId = props?.conversationId || null;
    const cfg = loadBgConfig();
    const resolved = getResolvedBg(cfg, conversationId);

    // Update badge
    const badge = section.querySelector('.ctp-bg-section__badge');
    if (badge) {
      if (conversationId) {
        badge.textContent = resolved.isOverride ? 'Custom for This Chat' : 'Using Global Default';
        badge.classList.toggle('ctp-bg-section__badge--override', resolved.isOverride);
      } else {
        badge.textContent = 'Global Default';
        badge.classList.remove('ctp-bg-section__badge--override');
      }
    }

    // Update custom thumbnail if user has stored custom image
    const customThumb = section.querySelector('[data-bg-id="custom"] .ctp-bg-tile__thumb');
    if (customThumb) {
      const thumbImgSig = resolved.customImage ? String(resolved.customImage.length) : '';
      if (customThumb.dataset.customSig !== thumbImgSig) {
        customThumb.dataset.customSig = thumbImgSig;
        const scope = `${section.dataset.scopeId || 's'}-thumb-custom`;
        customThumb.replaceChildren(createBgLayer('custom', resolved.customImage, scope, true));
      }
    }

    // Update selected preset tile
    section.querySelectorAll('.ctp-bg-tile').forEach((tile) => {
      const isSelected = tile.dataset.bgId === resolved.preset;
      tile.classList.toggle('ctp-bg-tile--selected', isSelected);
      tile.setAttribute('aria-selected', String(isSelected));
    });

    // Update intensity controls
    const hasVisual =
      resolved.preset !== 'none' && !(resolved.preset === 'custom' && !resolved.customImage);
    section.querySelectorAll('.ctp-bg-intensity__btn').forEach((btn) => {
      btn.disabled = !hasVisual;
      const isSelected = btn.dataset.intensity === resolved.intensity;
      btn.classList.toggle('ctp-bg-intensity__btn--selected', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
    });

    // Contextual action buttons
    const changeImgBtn = section.querySelector('[data-ctp-action="change-image"]');
    const clearImgBtn = section.querySelector('[data-ctp-action="clear-image"]');
    const useGlobalBtn = section.querySelector('[data-ctp-action="use-global"]');
    const resetAllBtn = section.querySelector('[data-ctp-action="reset-all"]');

    if (changeImgBtn) {
      changeImgBtn.hidden = resolved.preset !== 'custom';
      changeImgBtn.textContent = resolved.customImage ? 'Change Image' : 'Choose Image';
    }
    if (clearImgBtn) {
      clearImgBtn.hidden = !(resolved.preset === 'custom' && resolved.customImage);
    }
    if (useGlobalBtn) {
      useGlobalBtn.hidden = !(conversationId && resolved.isOverride);
    }
    if (resetAllBtn) {
      resetAllBtn.hidden = Boolean(conversationId || Object.keys(cfg.perChat).length === 0);
    }

    updateColorPickerPreview(bubblesEl, resolved);
  }

  function mutateBgConfig(bubblesEl, updater, statusEl) {
    const props = findPickerProps(bubblesEl);
    const conversationId = props?.conversationId || null;
    const cfg = loadBgConfig();
    const targetEntry = conversationId
      ? cfg.perChat[conversationId] || { ...cfg.global }
      : cfg.global;

    const nextEntry = updater(sanitizeBgEntry(targetEntry), cfg, conversationId);
    if (nextEntry === null && conversationId) {
      delete cfg.perChat[conversationId];
    } else if (nextEntry) {
      if (conversationId) {
        cfg.perChat[conversationId] = sanitizeBgEntry(nextEntry);
      } else {
        cfg.global = sanitizeBgEntry(nextEntry);
      }
    }

    const ok = saveBgConfig(cfg);
    if (statusEl) {
      statusEl.textContent = ok
        ? ''
        : 'Image is too large to save in browser storage. Try a smaller image.';
    }
    syncActiveBackground();
  }

  function injectBackgroundPicker(bubblesEl) {
    const hostCard = bubblesEl.parentElement;
    if (!hostCard) return;

    let section = hostCard.querySelector(':scope > .ctp-bg-section');
    if (section) {
      syncBackgroundPickerUI(section, bubblesEl);
      return;
    }

    bgSectionCounter += 1;
    const scopePrefix = `p${bgSectionCounter}`;

    section = document.createElement('div');
    section.className = 'ctp-bg-section';
    section.dataset.scopeId = scopePrefix;

    const header = document.createElement('div');
    header.className = 'ctp-bg-section__header';

    const title = document.createElement('span');
    title.className = 'ctp-bg-section__title';
    title.textContent = 'Chat Background';

    const badge = document.createElement('span');
    badge.className = 'ctp-bg-section__badge';
    header.append(title, badge);

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.hidden = true;

    const status = document.createElement('div');
    status.className = 'ctp-bg-status';

    const grid = document.createElement('div');
    grid.className = 'ctp-bg-section__grid';
    grid.setAttribute('role', 'listbox');
    grid.setAttribute('aria-label', 'Catppuccin Chat Background');

    BG_PRESETS.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctp-bg-tile';
      btn.dataset.bgId = item.id;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', 'false');
      btn.title = item.name;

      const thumb = document.createElement('div');
      thumb.className = 'ctp-bg-tile__thumb';
      thumb.appendChild(createBgLayer(item.id, null, `${scopePrefix}-${item.id}`, true));

      const label = document.createElement('span');
      label.className = 'ctp-bg-tile__label';
      label.textContent = item.name;

      btn.append(thumb, label);
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        if (item.id === 'custom') {
          const cfg = loadBgConfig();
          const convId = findPickerProps(bubblesEl)?.conversationId || null;
          const resolved = getResolvedBg(cfg, convId);
          if (!resolved.customImage) {
            fileInput.click();
            return;
          }
        }
        mutateBgConfig(bubblesEl, (entry) => ({ ...entry, preset: item.id }), status);
        syncBackgroundPickerUI(section, bubblesEl);
      });
      grid.appendChild(btn);
    });

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;
      try {
        const dataUrl = await readAndCompressImage(file);
        mutateBgConfig(
          bubblesEl,
          (entry) => ({ ...entry, preset: 'custom', customImage: dataUrl }),
          status
        );
        syncBackgroundPickerUI(section, bubblesEl);
      } catch (err) {
        status.textContent = err?.message || 'Failed to load custom image.';
      }
    });

    const controls = document.createElement('div');
    controls.className = 'ctp-bg-controls';

    const intensityGroup = document.createElement('div');
    intensityGroup.className = 'ctp-bg-intensity';
    intensityGroup.setAttribute('role', 'group');
    intensityGroup.setAttribute('aria-label', 'Background Intensity');

    BG_INTENSITIES.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctp-bg-intensity__btn';
      btn.dataset.intensity = opt.id;
      btn.textContent = opt.label;
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        mutateBgConfig(bubblesEl, (entry) => ({ ...entry, intensity: opt.id }), status);
        syncBackgroundPickerUI(section, bubblesEl);
      });
      intensityGroup.appendChild(btn);
    });

    const actions = document.createElement('div');
    actions.className = 'ctp-bg-actions';

    const changeImgBtn = document.createElement('button');
    changeImgBtn.type = 'button';
    changeImgBtn.className = 'ctp-bg-action-btn';
    changeImgBtn.dataset.ctpAction = 'change-image';
    changeImgBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      fileInput.click();
    });

    const clearImgBtn = document.createElement('button');
    clearImgBtn.type = 'button';
    clearImgBtn.className = 'ctp-bg-action-btn ctp-bg-action-btn--danger';
    clearImgBtn.dataset.ctpAction = 'clear-image';
    clearImgBtn.textContent = 'Clear Image';
    clearImgBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      mutateBgConfig(
        bubblesEl,
        (entry) => ({ ...entry, preset: 'none', customImage: null }),
        status
      );
      syncBackgroundPickerUI(section, bubblesEl);
    });

    const useGlobalBtn = document.createElement('button');
    useGlobalBtn.type = 'button';
    useGlobalBtn.className = 'ctp-bg-action-btn';
    useGlobalBtn.dataset.ctpAction = 'use-global';
    useGlobalBtn.textContent = 'Use Global Default';
    useGlobalBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      mutateBgConfig(bubblesEl, () => null, status);
      syncBackgroundPickerUI(section, bubblesEl);
    });

    const resetAllBtn = document.createElement('button');
    resetAllBtn.type = 'button';
    resetAllBtn.className = 'ctp-bg-action-btn ctp-bg-action-btn--danger';
    resetAllBtn.dataset.ctpAction = 'reset-all';
    resetAllBtn.textContent = 'Reset Per-Chat';
    resetAllBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      const cfg = loadBgConfig();
      cfg.perChat = {};
      saveBgConfig(cfg);
      syncActiveBackground();
      syncBackgroundPickerUI(section, bubblesEl);
    });

    actions.append(changeImgBtn, clearImgBtn, useGlobalBtn, resetAllBtn);
    controls.append(intensityGroup, actions);
    section.append(header, grid, controls, status, fileInput);
    hostCard.appendChild(section);
    syncBackgroundPickerUI(section, bubblesEl);
  }

  function createExternalLinkIcon() {
    const icon = document.createElementNS(SVG_NS, 'svg');
    icon.setAttribute('class', 'ctp-settings-note__ext-icon');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('aria-hidden', 'true');

    const box = document.createElementNS(SVG_NS, 'path');
    box.setAttribute(
      'd',
      'M13 9.5V12.5C13 13.3284 12.3284 14 11.5 14H3.5C2.67157 14 2 13.3284 2 12.5V4.5C2 3.67157 2.67157 3 3.5 3H6.5'
    );
    box.setAttribute('stroke', 'currentColor');
    box.setAttribute('stroke-width', '1.6');
    box.setAttribute('stroke-linecap', 'round');

    const arrow = document.createElementNS(SVG_NS, 'path');
    arrow.setAttribute('d', 'M9.5 2H14V6.5M14 2L7.5 8.5');
    arrow.setAttribute('stroke', 'currentColor');
    arrow.setAttribute('stroke-width', '1.6');
    arrow.setAttribute('stroke-linecap', 'round');
    arrow.setAttribute('stroke-linejoin', 'round');

    icon.append(box, arrow);
    return icon;
  }

  function createRepoLink() {
    const link = document.createElement('a');
    link.className = 'ctp-settings-note__link';
    link.href = 'https://github.com/venykrid/antenna-for-signal';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = 'github.com/venykrid/antenna-for-signal';
    link.textContent = 'venykrid';
    link.appendChild(createExternalLinkIcon());
    return link;
  }

  const observedWelcomeContainers = typeof WeakSet === 'function' ? new WeakSet() : null;

  function syncWelcomeCardBounds(welcomeEl, backdropEl) {
    if (!welcomeEl.isConnected || !backdropEl.isConnected) return;
    const hostRect = welcomeEl.getBoundingClientRect();
    if (hostRect.height <= 0) return;

    const selectors = [
      '.module-splash-screen__logo',
      '.Inbox__welcome',
      '.Inbox__whatsnew',
      '.ctp-welcome-note',
    ];
    let minTop = Infinity;
    let maxBottom = -Infinity;

    selectors.forEach((sel) => {
      const el = welcomeEl.querySelector(`:scope > ${sel}`);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0 && rect.width <= 0) return;
      if (rect.top < minTop) minTop = rect.top;
      if (rect.bottom > maxBottom) maxBottom = rect.bottom;
    });

    if (!Number.isFinite(minTop) || !Number.isFinite(maxBottom)) return;
    const padY = 28;
    const topPx = Math.max(12, Math.round(minTop - hostRect.top - padY));
    const heightPx = Math.round(maxBottom - minTop + padY * 2);
    backdropEl.style.top = `${topPx}px`;
    backdropEl.style.height = `${heightPx}px`;
  }

  function injectWelcomeCard(welcomeEl) {
    let backdrop = welcomeEl.querySelector(':scope > .ctp-welcome-card-bg');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'ctp-welcome-card-bg';
      backdrop.setAttribute('aria-hidden', 'true');
      welcomeEl.prepend(backdrop);
    }

    if (!welcomeEl.querySelector(':scope > .ctp-welcome-note')) {
      const note = document.createElement('div');
      note.className = 'ctp-welcome-note';

      const row = document.createElement('div');
      row.className = 'ctp-welcome-note__row';

      const dot = document.createElement('span');
      dot.className = 'ctp-settings-note__dot';

      const title = document.createElement('span');
      title.textContent = 'Antenna for Signal active';

      const tag = document.createElement('span');
      tag.className = 'ctp-settings-note__tag';
      tag.textContent = 'Latte / Mocha';

      row.append(dot, title, tag);

      const sub = document.createElement('div');
      sub.className = 'ctp-welcome-note__sub';
      const byText = document.createElement('span');
      byText.textContent = 'Mod by';
      const hintText = document.createElement('span');
      hintText.textContent = '\u00b7 Customize in Appearance';
      sub.append(byText, createRepoLink(), hintText);

      note.append(row, sub);

      const whatsNew = welcomeEl.querySelector(':scope > .Inbox__whatsnew');
      const welcomeTitle = welcomeEl.querySelector(':scope > .Inbox__welcome');
      const anchor = whatsNew || welcomeTitle;
      if (anchor && anchor.nextSibling) {
        welcomeEl.insertBefore(note, anchor.nextSibling);
      } else {
        welcomeEl.appendChild(note);
      }
    }

    syncWelcomeCardBounds(welcomeEl, backdrop);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => syncWelcomeCardBounds(welcomeEl, backdrop));
    }

    if (
      observedWelcomeContainers &&
      typeof ResizeObserver === 'function' &&
      !observedWelcomeContainers.has(welcomeEl)
    ) {
      observedWelcomeContainers.add(welcomeEl);
      const ro = new ResizeObserver(() => {
        const bg = welcomeEl.querySelector(':scope > .ctp-welcome-card-bg');
        if (bg) syncWelcomeCardBounds(welcomeEl, bg);
      });
      ro.observe(welcomeEl);
    }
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
    title.textContent = 'Antenna for Signal';

    const tag = document.createElement('span');
    tag.className = 'ctp-settings-note__tag';
    tag.textContent = 'Latte / Mocha';

    header.append(dot, title, tag);

    const body = document.createElement('p');
    body.className = 'ctp-settings-note__body';
    body.textContent =
      'Antenna for Signal mod active (Catppuccin colors by default) — customize system sync, presets & component colors under Appearance \u2192 Theme, and chat bubbles & backgrounds under Appearance \u2192 Global Chat Color/Background.';

    const footer = document.createElement('div');
    footer.className = 'ctp-settings-note__footer';

    const prefix = document.createElement('span');
    prefix.textContent = 'Created by';

    footer.append(prefix, createRepoLink());
    card.append(header, body, footer);
    scrollAreaEl.appendChild(card);
  }

  /* ------------------------------------------------------------------------
   * Slow Parallax Background Pattern Scrolling
   * ------------------------------------------------------------------------ */
  const BG_PARALLAX_RATE = 0.22;
  const observedParallaxScrollers = typeof WeakSet === 'function' ? new WeakSet() : null;
  let parallaxOffsetY = 0;
  let parallaxRafPending = false;

  function applyBgParallax(offsetY) {
    const pat = document.querySelector(
      '.ctp-bg-canvas > .ctp-bg-canvas__layer:not(.ctp-bg-canvas__layer--exiting) pattern'
    );
    if (!pat) return;
    const y = prefersReducedMotion() ? 0 : offsetY;
    const base = pat.dataset.ctpBaseTransform || '';
    const nextTransform =
      Math.abs(y) < 0.01
        ? base
        : base
          ? `translate(0 ${y.toFixed(2)}) ${base}`
          : `translate(0 ${y.toFixed(2)})`;
    if (nextTransform) {
      if (pat.getAttribute('patternTransform') !== nextTransform) {
        pat.setAttribute('patternTransform', nextTransform);
      }
    } else if (pat.hasAttribute('patternTransform')) {
      pat.removeAttribute('patternTransform');
    }
  }

  function scheduleBgParallax(offsetY) {
    parallaxOffsetY = offsetY;
    if (parallaxRafPending) return;
    parallaxRafPending = true;
    const raf =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (fn) => setTimeout(fn, 16);
    raf(() => {
      parallaxRafPending = false;
      applyBgParallax(parallaxOffsetY);
    });
  }

  function isSettingsScroller(scroller) {
    return (
      scroller.classList.contains('Preferences__page') ||
      Boolean(
        scroller.matches?.('[data-axo-scroll-area-viewport]') &&
          scroller.closest?.('.Preferences')
      )
    );
  }

  function computeScrollerParallaxY(scroller) {
    if (scroller.classList.contains('module-timeline__messages__container')) {
      const scrollBottom = Math.max(
        0,
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
      );
      return scrollBottom * BG_PARALLAX_RATE;
    }
    if (isSettingsScroller(scroller)) {
      return -scroller.scrollTop * BG_PARALLAX_RATE;
    }
    return 0;
  }

  function syncBgParallaxFromActiveScroller() {
    if (prefersReducedMotion()) {
      applyBgParallax(0);
      return;
    }
    const prefsPage =
      document.querySelector('.Preferences__page') ||
      document.querySelector('.Preferences > :not(.NavSidebar) [data-axo-scroll-area-viewport]');
    if (prefsPage && prefsPage.offsetParent !== null) {
      parallaxOffsetY = computeScrollerParallaxY(prefsPage);
      applyBgParallax(parallaxOffsetY);
      return;
    }
    const timelineScroller = document.querySelector(
      '.Inbox__conversation-stack .module-timeline__messages__container'
    );
    if (timelineScroller) {
      parallaxOffsetY = computeScrollerParallaxY(timelineScroller);
      applyBgParallax(parallaxOffsetY);
    } else {
      parallaxOffsetY = 0;
      applyBgParallax(0);
    }
  }

  function syncBgParallaxScrollers() {
    if (!observedParallaxScrollers) return;
    document
      .querySelectorAll(
        '.module-timeline__messages__container, .Preferences__page, .Preferences > :not(.NavSidebar) [data-axo-scroll-area-viewport]'
      )
      .forEach((scroller) => {
        if (observedParallaxScrollers.has(scroller)) return;
        observedParallaxScrollers.add(scroller);
        scroller.addEventListener(
          'scroll',
          () => {
            if (prefersReducedMotion()) return;
            scheduleBgParallax(computeScrollerParallaxY(scroller));
          },
          { passive: true }
        );
      });
    syncBgParallaxFromActiveScroller();
  }

  /* ------------------------------------------------------------------------
   * Dynamic Composer / Reply Height Clearance + Typing Indicator Auto-Scroll
   * ------------------------------------------------------------------------ */
  const scrollerTrackers = typeof WeakMap === 'function' ? new WeakMap() : null;
  const observedComposers = typeof WeakSet === 'function' ? new WeakSet() : null;
  const composerHeights = typeof WeakMap === 'function' ? new WeakMap() : null;
  const observedTypingWrappers = typeof WeakSet === 'function' ? new WeakSet() : null;

  function ensureScrollerTracker(scroller) {
    if (!scrollerTrackers) {
      return { nearBottom: true, lastScrollTs: 0 };
    }
    let tracker = scrollerTrackers.get(scroller);
    if (tracker) return tracker;

    const initialDist = Math.max(
      0,
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
    );
    tracker = {
      nearBottom: initialDist <= 110,
      lastScrollTs: 0,
    };
    scrollerTrackers.set(scroller, tracker);

    scroller.addEventListener(
      'scroll',
      () => {
        const dist = Math.max(
          0,
          scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
        );
        tracker.nearBottom = dist <= 72;
        tracker.lastScrollTs = Date.now();
      },
      { passive: true }
    );
    return tracker;
  }

  function snapTimelineToBottom(scroller, extraThreshold = 0) {
    if (!scroller || !scroller.isConnected) return;
    const tracker = ensureScrollerTracker(scroller);
    const dist = Math.max(0, scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight);
    if (tracker.nearBottom || dist <= 96 + extraThreshold) {
      scroller.scrollTop = scroller.scrollHeight;
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          if (scroller.isConnected) {
            scroller.scrollTop = scroller.scrollHeight;
          }
        });
      }
    }
  }

  function updateComposerHeight(compArea) {
    const panel =
      compArea.closest('.ConversationPanel') || compArea.closest('.ConversationView__pane');
    if (!panel) return;
    const height = Math.ceil(compArea.getBoundingClientRect().height);
    if (height <= 0) return;

    const prevHeight = composerHeights ? composerHeights.get(compArea) : undefined;
    panel.style.setProperty('--ctp-composer-height', `${height}px`);
    if (composerHeights) composerHeights.set(compArea, height);

    if (prevHeight != null && height > prevHeight) {
      const delta = height - prevHeight;
      const scroller = panel.querySelector('.module-timeline__messages__container');
      if (scroller) {
        snapTimelineToBottom(scroller, delta);
      }
    }
  }

  function syncComposerClearance() {
    document.querySelectorAll('.ConversationView__composition-area').forEach((compArea) => {
      updateComposerHeight(compArea);
      if (
        observedComposers &&
        typeof ResizeObserver === 'function' &&
        !observedComposers.has(compArea)
      ) {
        observedComposers.add(compArea);
        const ro = new ResizeObserver(() => {
          if (compArea.isConnected) updateComposerHeight(compArea);
        });
        ro.observe(compArea);
      }
    });
  }

  function syncTypingAutoScroll() {
    document
      .querySelectorAll('.module-message__container-outer--typing-bubble')
      .forEach((bubbleOuter) => {
        const scroller = bubbleOuter.closest('.module-timeline__messages__container');
        if (!scroller) return;
        ensureScrollerTracker(scroller);

        const msgRow = bubbleOuter.closest('.module-message');
        const animRoot = msgRow?.parentElement || msgRow || bubbleOuter;

        if (observedTypingWrappers && !observedTypingWrappers.has(animRoot)) {
          observedTypingWrappers.add(animRoot);
          snapTimelineToBottom(scroller);
          if (typeof ResizeObserver === 'function') {
            let prevH = animRoot.getBoundingClientRect().height;
            const ro = new ResizeObserver(() => {
              if (!animRoot.isConnected || !scroller.isConnected) return;
              const nextH = animRoot.getBoundingClientRect().height;
              if (nextH >= prevH && nextH > 0) {
                snapTimelineToBottom(scroller);
              }
              prevH = nextH;
            });
            ro.observe(animRoot);
          }
        }
      });
  }

  window.addEventListener('focus', () => {
    document
      .querySelectorAll('.module-message__container-outer--typing-bubble')
      .forEach((bubbleOuter) => {
        const scroller = bubbleOuter.closest('.module-timeline__messages__container');
        if (scroller) snapTimelineToBottom(scroller);
      });
  });

  /* ------------------------------------------------------------------------
   * Profile Pictures / Initials on Reaction Pills
   * ------------------------------------------------------------------------ */
  const MAX_REACTION_AVATARS = 3;
  const SIGNAL_AVATAR_COLOR_MAP = {
    crimson: 'var(--ctp-red)',
    vermilion: 'var(--ctp-peach)',
    burlap: 'var(--ctp-yellow)',
    forest: 'var(--ctp-green)',
    wintergreen: 'var(--ctp-teal)',
    teal: 'var(--ctp-teal)',
    blue: 'var(--ctp-blue)',
    indigo: 'var(--ctp-lavender)',
    violet: 'var(--ctp-mauve)',
    plum: 'var(--ctp-pink)',
    taupe: 'var(--ctp-rosewater)',
    steel: 'var(--ctp-sapphire)',
    ultramarine: 'var(--ctp-blue)',
  };
  const FALLBACK_AVATAR_COLORS = [
    'var(--ctp-teal)',
    'var(--ctp-sapphire)',
    'var(--ctp-lavender)',
    'var(--ctp-mauve)',
    'var(--ctp-pink)',
    'var(--ctp-peach)',
    'var(--ctp-green)',
    'var(--ctp-blue)',
    'var(--ctp-flamingo)',
    'var(--ctp-yellow)',
  ];

  function getFiber(node) {
    if (!node) return null;
    const key = Object.keys(node).find(
      (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
    );
    return key ? node[key] : null;
  }

  function findReactionListFiber(reactionsEl) {
    let fiber = getFiber(reactionsEl);
    let depth = 0;
    while (fiber && depth < 15) {
      const props = fiber.memoizedProps;
      if (props && Array.isArray(props.reactions)) {
        return fiber;
      }
      fiber = fiber.return;
      depth += 1;
    }
    return null;
  }

  function getOrderedReactionGroups(reactionsFiber) {
    // Primary: read Signal's memoized zDt(reactions, 'parent') hook directly so
    // group ordering matches Signal's exact rendered pill order (including skin tones).
    const firstHookVal = reactionsFiber.memoizedState?.memoizedState?.[0];
    if (
      Array.isArray(firstHookVal) &&
      firstHookVal.every((grp) => Array.isArray(grp) && grp[0]?.from)
    ) {
      return firstHookVal;
    }

    // Fallback: group by emoji string using the same sort order (isMe desc, timestamp desc).
    const raw = reactionsFiber.memoizedProps?.reactions;
    if (!Array.isArray(raw) || raw.length === 0) return [];
    const byEmoji = new Map();
    for (const item of raw) {
      if (!item || !item.from) continue;
      const key = String(item.emoji || '');
      let list = byEmoji.get(key);
      if (!list) {
        list = [];
        byEmoji.set(key, list);
      }
      list.push(item);
    }
    const groups = Array.from(byEmoji.values()).map((grp) =>
      grp.slice().sort((a, b) => {
        const meDiff = (b.from.isMe ? 1 : 0) - (a.from.isMe ? 1 : 0);
        if (meDiff !== 0) return meDiff;
        return (b.timestamp || 0) - (a.timestamp || 0);
      })
    );
    groups.sort((a, b) => {
      if (b.length !== a.length) return b.length - a.length;
      return (b[0]?.timestamp || 0) - (a[0]?.timestamp || 0);
    });
    return groups;
  }

  function getAvatarInitials(from) {
    const raw = String(from?.title || from?.profileName || (from?.isMe ? 'Me' : '?')).trim();
    if (!raw) return '?';
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      const a = Array.from(parts[0])[0] || '';
      const b = Array.from(parts[parts.length - 1])[0] || '';
      return `${a}${b}`.toUpperCase();
    }
    return (Array.from(parts[0])[0] || '?').toUpperCase();
  }

  function getAvatarAccentColor(from) {
    if (from?.color && SIGNAL_AVATAR_COLOR_MAP[from.color]) {
      return SIGNAL_AVATAR_COLOR_MAP[from.color];
    }
    const seed = String(from?.id || from?.title || from?.profileName || 'x');
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) {
      hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    }
    return FALLBACK_AVATAR_COLORS[hash % FALLBACK_AVATAR_COLORS.length];
  }

  function syncReactionAvatars() {
    document.querySelectorAll('.module-message__reactions').forEach((reactionsEl) => {
      const fiber = findReactionListFiber(reactionsEl);
      if (!fiber) return;
      const groups = getOrderedReactionGroups(fiber);
      if (groups.length === 0) return;

      const buttons = reactionsEl.querySelectorAll(':scope > .module-message__reactions__reaction');
      buttons.forEach((btn, idx) => {
        // Skip Signal's "+N" overflow pill
        if (btn.querySelector('.module-message__reactions__reaction__count--no-emoji')) {
          const stale = btn.querySelector(':scope > .ctp-reaction-avatars');
          if (stale) stale.remove();
          delete btn.dataset.ctpAvatarsSig;
          return;
        }

        const group = groups[idx];
        if (!Array.isArray(group) || group.length === 0) return;

        const uniqueReactors = [];
        const seenIds = new Set();
        for (const entry of group) {
          const from = entry?.from;
          if (!from) continue;
          const uid = String(from.id || from.phoneNumber || from.title || uniqueReactors.length);
          if (seenIds.has(uid)) continue;
          seenIds.add(uid);
          uniqueReactors.push(from);
        }
        if (uniqueReactors.length === 0) return;

        const names = uniqueReactors.map((from) =>
          from.isMe ? 'You' : from.title || from.profileName || 'Someone'
        );
        const tooltip =
          names.length <= 4
            ? names.join(', ')
            : `${names.slice(0, 4).join(', ')} +${names.length - 4}`;
        if (btn.title !== tooltip) btn.title = tooltip;

        const shown = uniqueReactors.slice(0, MAX_REACTION_AVATARS);
        const sig = shown
          .map(
            (from) =>
              `${from.id || ''}|${from.avatarUrl || ''}|${from.title || ''}|${from.color || ''}`
          )
          .join(';');

        let container = btn.querySelector(':scope > .ctp-reaction-avatars');
        if (btn.dataset.ctpAvatarsSig === sig && container) return;
        btn.dataset.ctpAvatarsSig = sig;

        if (!container) {
          container = document.createElement('span');
          container.className = 'ctp-reaction-avatars';
          container.setAttribute('aria-hidden', 'true');
          btn.appendChild(container);
        }

        const nodes = shown.map((from) => {
          const av = document.createElement('span');
          av.className = 'ctp-reaction-avatar';
          if (typeof from.avatarUrl === 'string' && from.avatarUrl.length > 0) {
            av.classList.add('ctp-reaction-avatar--img');
            av.style.backgroundImage = `url("${from.avatarUrl.replace(/"/g, '\\"')}")`;
          } else {
            av.classList.add('ctp-reaction-avatar--initials');
            av.textContent = getAvatarInitials(from);
            av.style.setProperty('--ctp-avatar-bg', getAvatarAccentColor(from));
          }
          return av;
        });
        container.replaceChildren(...nodes);
      });
    });
  }

  let lastSettingsState = null;
  let pendingSettingsExit = null;
  const SETTINGS_IN_CLASSES = [
    'ctp-settings-in-up',
    'ctp-settings-in-down',
    'ctp-settings-in-forward',
    'ctp-settings-in-back',
  ];

  function getSettingsSidebarIndex() {
    const scrollArea = document.querySelector('.Preferences__scroll-area');
    if (!scrollArea) return -1;
    if (scrollArea.querySelector('.Preferences__profile-chip--selected')) return 0;
    const navButtons = Array.from(scrollArea.querySelectorAll(':scope > button'));
    const activeIdx = navButtons.findIndex((b) => b.getAttribute('aria-current') === 'page');
    return activeIdx >= 0 ? activeIdx + 1 : -1;
  }

  function computeSettingsDirection(prev, next) {
    if (!prev) return 'up';
    if (!prev.hasBack && next.hasBack) return 'forward';
    if (prev.hasBack && !next.hasBack) return 'back';
    if (prev.sidebarIndex >= 0 && next.sidebarIndex >= 0 && prev.sidebarIndex !== next.sidebarIndex) {
      return next.sidebarIndex < prev.sidebarIndex ? 'down' : 'up';
    }
    return 'up';
  }

  function getSettingsRoot() {
    return document.querySelector('.Preferences > :not(.NavSidebar)');
  }

  function getSettingsParts(root) {
    const headerEl =
      root.querySelector(':scope > .Preferences__title .Preferences__title--header') ||
      root.querySelector(':scope > header h1') ||
      root.querySelector(':scope > header');
    const bodyEl =
      root.querySelector(':scope > .Preferences__page .Preferences__settings-pane') ||
      root.querySelector(':scope > main') ||
      root.querySelector(':scope > .Preferences__page');
    const pageContainer =
      root.querySelector(':scope > .Preferences__page') || root.querySelector(':scope > main');
    const hasBack = Boolean(
      root.querySelector(':scope > .Preferences__title button, :scope > header button')
    );
    return { headerEl, bodyEl, pageContainer, hasBack };
  }

  function getSettingsScrollEl(pageContainer) {
    if (!pageContainer) return null;
    if (pageContainer.classList.contains('Preferences__page')) return pageContainer;
    return pageContainer.querySelector('[data-axo-scroll-area-viewport]') || pageContainer;
  }

  function animateSettingsPageIfChanged() {
    const root = getSettingsRoot();
    const parts = root ? getSettingsParts(root) : null;
    if (!root || !parts || !parts.bodyEl) {
      lastSettingsState = null;
      pendingSettingsExit = null;
      return;
    }

    const { headerEl, bodyEl, hasBack } = parts;
    const headerTitle = headerEl?.textContent?.trim() || '';
    const firstChildTagClass = bodyEl.firstElementChild
      ? `${bodyEl.firstElementChild.tagName}:${bodyEl.firstElementChild.className}`
      : '';
    const sidebarIndex = getSettingsSidebarIndex();
    const key = `${headerTitle}::${sidebarIndex}::${hasBack ? 1 : 0}::${firstChildTagClass}`;

    if (!lastSettingsState) {
      lastSettingsState = { key, sidebarIndex, hasBack };
      pendingSettingsExit = null;
      return;
    }

    if (key !== lastSettingsState.key) {
      const dir = computeSettingsDirection(lastSettingsState, { sidebarIndex, hasBack });
      lastSettingsState = { key, sidebarIndex, hasBack };

      if (!prefersReducedMotion()) {
        if (pendingSettingsExit && Date.now() - pendingSettingsExit.ts < 300) {
          const ghost = pendingSettingsExit.clone;
          const savedScrollTop = pendingSettingsExit.scrollTop || 0;
          ghost.classList.add('ctp-settings-exit-ghost', `ctp-settings-out-${dir}`);
          ghost.setAttribute('aria-hidden', 'true');
          ghost.setAttribute('inert', '');
          ghost.style.pointerEvents = 'none';
          root.appendChild(ghost);
          if (savedScrollTop > 0) {
            const ghostScrollEl = getSettingsScrollEl(ghost);
            if (ghostScrollEl) ghostScrollEl.scrollTop = savedScrollTop;
          }
          setTimeout(() => {
            ghost.remove();
          }, 210);
        }
        pendingSettingsExit = null;

        const inClass = `ctp-settings-in-${dir}`;
        bodyEl.classList.remove(...SETTINGS_IN_CLASSES);
        void bodyEl.offsetWidth;
        bodyEl.classList.add(inClass);

        if (headerEl) {
          headerEl.classList.remove(...SETTINGS_IN_CLASSES);
          void headerEl.offsetWidth;
          headerEl.classList.add(inClass);
        }
      } else {
        pendingSettingsExit = null;
      }
    }
  }

  function prefersReducedMotion() {
    return Boolean(
      typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function stripIdsAndMuteMedia(root) {
    if (root.hasAttribute('id')) root.removeAttribute('id');
    root.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    root.querySelectorAll('video, audio').forEach((media) => {
      try {
        media.muted = true;
        if (typeof media.pause === 'function') media.pause();
      } catch (_err) {}
    });
  }

  function mountExitGhost(clone, parent, durationMs) {
    const existing = document.querySelectorAll('.ctp-exit-ghost');
    if (existing.length >= 6) {
      existing[0].remove();
    }
    clone.classList.add('ctp-exit-ghost');
    clone.setAttribute('aria-hidden', 'true');
    clone.setAttribute('inert', '');
    clone.style.pointerEvents = 'none';

    const target = parent && parent.isConnected ? parent : document.body;
    if (!target) return;
    target.appendChild(clone);
    setTimeout(() => {
      clone.remove();
    }, durationMs + 50);
  }

  function findRemovedMatches(node, selector) {
    const matches = [];
    if (node.matches(selector)) matches.push(node);
    node.querySelectorAll(selector).forEach((el) => matches.push(el));
    return matches;
  }

  /* ------------------------------------------------------------------------
   * Reply Menu Slide-In/Out & Outgoing Message Send Animation
   * ------------------------------------------------------------------------ */
  const quoteHeights = typeof WeakMap === 'function' ? new WeakMap() : null;
  const observedQuotes = typeof WeakSet === 'function' ? new WeakSet() : null;
  const animatedSentMessages = typeof WeakSet === 'function' ? new WeakSet() : null;
  let lastTrackedConvId = null;
  let convOpenedAt = Date.now();
  let lastSendIntentAt = 0;

  document.addEventListener(
    'keydown',
    (event) => {
      if (
        event.key === 'Enter' &&
        !event.shiftKey &&
        !event.isComposing &&
        event.target?.closest?.('.ConversationView__composition-area')
      ) {
        lastSendIntentAt = Date.now();
      }
    },
    true
  );

  document.addEventListener(
    'click',
    (event) => {
      if (event.target?.closest?.('.ConversationView__composition-area button')) {
        lastSendIntentAt = Date.now();
      }
    },
    true
  );

  function trackConversationSwitch() {
    const convId = getActiveConversationId();
    if (convId !== lastTrackedConvId) {
      lastTrackedConvId = convId;
      convOpenedAt = Date.now();
    }
  }

  function observeQuoteHeight(quoteEl) {
    if (!quoteEl || !quoteEl.isConnected) return;
    const h = Math.ceil(quoteEl.scrollHeight || quoteEl.getBoundingClientRect().height || 0);
    if (h > 0 && quoteHeights) {
      quoteHeights.set(quoteEl, h);
    }
    if (observedQuotes && typeof ResizeObserver === 'function' && !observedQuotes.has(quoteEl)) {
      observedQuotes.add(quoteEl);
      const ro = new ResizeObserver(() => {
        if (!quoteEl.isConnected || quoteEl.hasAttribute('data-ctp-quote-entering')) return;
        const nextH = Math.ceil(quoteEl.scrollHeight || quoteEl.getBoundingClientRect().height || 0);
        if (nextH > 0 && quoteHeights) {
          quoteHeights.set(quoteEl, nextH);
        }
      });
      ro.observe(quoteEl);
    }
  }

  function syncQuoteObservers() {
    document
      .querySelectorAll('.ConversationView__composition-area .quote-wrapper:not(.ctp-exit-ghost)')
      .forEach(observeQuoteHeight);
  }

  function findMessageRowProps(bubbleEl) {
    const msgRoot = bubbleEl.closest('.module-message') || bubbleEl;
    let fiber = getFiber(msgRoot) || getFiber(bubbleEl);
    let depth = 0;
    while (fiber && depth < 35) {
      const props = fiber.memoizedProps;
      if (props && props.direction === 'outgoing') {
        return props;
      }
      fiber = fiber.return;
      depth += 1;
    }
    return null;
  }

  function isNearTimelineBottom(bubbleEl) {
    const msgRow = bubbleEl.closest('.module-message');
    const timelineList = msgRow?.closest('.module-timeline__messages');
    if (!msgRow || !timelineList) return false;
    const rows = timelineList.querySelectorAll('.module-message');
    const len = rows.length;
    if (len === 0) return false;
    return rows[len - 1] === msgRow || (len >= 2 && rows[len - 2] === msgRow);
  }

  function maybeAnimateSendingBubble(bubbleEl) {
    if (
      prefersReducedMotion() ||
      !bubbleEl ||
      !bubbleEl.isConnected ||
      !bubbleEl.closest('.ConversationView__timeline') ||
      bubbleEl.classList.contains('module-message__container--sticker-like') ||
      bubbleEl.classList.contains('module-message__container--emoji') ||
      bubbleEl.classList.contains('module-message__container--deleted-for-everyone') ||
      (animatedSentMessages && animatedSentMessages.has(bubbleEl))
    ) {
      return;
    }

    trackConversationSwitch();
    if (Date.now() - convOpenedAt < 350) return;
    if (!isNearTimelineBottom(bubbleEl)) return;

    const props = findMessageRowProps(bubbleEl);
    const isSending = props?.status === 'sending';
    const isJustSent =
      typeof props?.timestamp === 'number' && Math.abs(Date.now() - props.timestamp) < 8000;
    const hasRecentIntent = Date.now() - lastSendIntentAt < 2500;
    if (!isSending && !isJustSent && !hasRecentIntent) return;

    if (animatedSentMessages) animatedSentMessages.add(bubbleEl);
    bubbleEl.setAttribute('data-ctp-sending', 'true');

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      bubbleEl.setAttribute('data-ctp-sending', 'done');
      bubbleEl.removeEventListener('animationend', onAnimEnd);
    };
    const onAnimEnd = (event) => {
      if (event.target === bubbleEl && event.animationName === 'ctp-msg-send-rise') {
        cleanup();
      }
    };
    bubbleEl.addEventListener('animationend', onAnimEnd);
    setTimeout(cleanup, 480);
  }

  function handleAddedNodes(mutations) {
    if (!document.body) return;
    trackConversationSwitch();

    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.classList.contains('ctp-exit-ghost') || node.closest?.('.ctp-exit-ghost')) {
          continue;
        }

        // 1. Reply menu quote bar slide-in
        const quotes = [];
        if (node.matches('.quote-wrapper') && node.closest('.ConversationView__composition-area')) {
          quotes.push(node);
        } else if (
          mutation.target?.closest?.('.ConversationView__composition-area') ||
          node.querySelector?.('.ConversationView__composition-area .quote-wrapper')
        ) {
          node.querySelectorAll('.quote-wrapper').forEach((q) => {
            if (q.closest('.ConversationView__composition-area')) quotes.push(q);
          });
        }
        for (const quoteEl of quotes) {
          const col = quoteEl.closest('.CompositionArea__row--column');
          if (col) {
            col.querySelectorAll(':scope > .ctp-quote-exit-ghost').forEach((g) => g.remove());
          }
          observeQuoteHeight(quoteEl);
          if (!prefersReducedMotion()) {
            const h = quoteHeights?.get(quoteEl) || Math.ceil(quoteEl.scrollHeight || 56);
            quoteEl.style.setProperty('--ctp-quote-height', `${h}px`);
            quoteEl.removeAttribute('data-ctp-quote-entering');
            void quoteEl.offsetWidth;
            quoteEl.setAttribute('data-ctp-quote-entering', 'true');
            let done = false;
            const finishQuoteIn = () => {
              if (done) return;
              done = true;
              quoteEl.removeAttribute('data-ctp-quote-entering');
              quoteEl.removeEventListener('animationend', onQuoteAnimEnd);
            };
            const onQuoteAnimEnd = (ev) => {
              if (ev.target === quoteEl && ev.animationName === 'ctp-quote-slide-in') {
                finishQuoteIn();
              }
            };
            quoteEl.addEventListener('animationend', onQuoteAnimEnd);
            setTimeout(finishQuoteIn, 195);
          }
        }

        // 2. Newly sent outgoing message emerging from behind compose box
        if (!prefersReducedMotion()) {
          const outgoingBubbles = findRemovedMatches(node, '.module-message__container--outgoing');
          for (const bubble of outgoingBubbles) {
            maybeAnimateSendingBubble(bubble);
          }
        }
      }
    }
  }

  /* ------------------------------------------------------------------------
   * Active Chat Color / Gradient Sync (Header Title, Compose Glow, Sidebar)
   * ------------------------------------------------------------------------ */
  const SIGNAL_SOLID_PRESETS = {
    crimson: '#cf163e',
    vermilion: '#c73f0a',
    burlap: '#6f6a58',
    forest: '#3b7845',
    wintergreen: '#1d8663',
    teal: '#077d92',
    blue: '#336ba3',
    indigo: '#6058ca',
    violet: '#9932c8',
    plum: '#aa377a',
    taupe: '#8f616a',
    steel: '#71717f',
  };

  const SIGNAL_GRADIENT_PRESETS = {
    ultramarine: { deg: 180, start: '#0552f0', end: '#2c6bed' },
    basil: { deg: 180, start: '#2f9373', end: '#077343' },
    ember: { deg: 168, start: '#e57c00', end: '#5e0000' },
    fluorescent: { deg: 192, start: '#ec13dd', end: '#1b36c6' },
    infrared: { deg: 192, start: '#f65560', end: '#442ced' },
    lagoon: { deg: 180, start: '#004066', end: '#32867d' },
    midnight: { deg: 180, start: '#2c2c3a', end: '#787891' },
    sea: { deg: 180, start: '#498fd4', end: '#2c66a0' },
    sublime: { deg: 180, start: '#6281d5', end: '#974460' },
    tangerine: { deg: 192, start: '#db7133', end: '#911231' },
  };

  function argbIntToHex(num) {
    const rgb = (num >>> 0) & 0xffffff;
    return `#${rgb.toString(16).padStart(6, '0')}`;
  }

  function hexToRgb(hex) {
    const clean = String(hex || '').replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    const n = parseInt(clean, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbToHex(r, g, b) {
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return (
      '#' +
      [clamp(r), clamp(g), clamp(b)]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h /= 6;
    }
    return { h, s, l };
  }

  function hslToHex(h, s, l) {
    if (s === 0) {
      const v = Math.round(l * 255);
      return rgbToHex(v, v, v);
    }
    const hue2rgb = (p, q, t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return rgbToHex(
      hue2rgb(p, q, h + 1 / 3) * 255,
      hue2rgb(p, q, h) * 255,
      hue2rgb(p, q, h - 1 / 3) * 255
    );
  }

  function ensureReadableTextHex(hex, isDark) {
    const rgb = hexToRgb(hex);
    if (!rgb) return hex;
    const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    if (isDark && l < 0.6) {
      const nextL = 0.62 + (l / 0.6) * 0.1;
      return hslToHex(h, s, nextL);
    }
    if (!isDark && l > 0.48) {
      const nextL = 0.36 + ((l - 0.48) / 0.52) * 0.1;
      return hslToHex(h, s, nextL);
    }
    return hex;
  }

  function parseCssColorToHex(cssColor) {
    if (!cssColor) return null;
    const trimmed = cssColor.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
    if (/^#[0-9a-fA-F]{8}$/.test(trimmed)) return `#${trimmed.slice(1, 7).toLowerCase()}`;
    const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgbMatch) {
      return rgbToHex(Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3]));
    }
    return null;
  }

  function resolveBubbleColorSpec(bubbleColor, customChatColors) {
    if (!bubbleColor) return null;
    if (bubbleColor.bubbleColorPreset != null) {
      const name = bubbleColor.bubbleColorPreset;
      if (SIGNAL_SOLID_PRESETS[name]) {
        const hex = SIGNAL_SOLID_PRESETS[name];
        return { isGradient: false, cssBg: hex, start: hex, end: hex, deg: 135 };
      }
      if (SIGNAL_GRADIENT_PRESETS[name]) {
        const g = SIGNAL_GRADIENT_PRESETS[name];
        return {
          isGradient: true,
          cssBg: `linear-gradient(${g.deg}deg, ${g.start}, ${g.end})`,
          start: g.start,
          end: g.end,
          deg: g.deg,
        };
      }
    }
    if (bubbleColor.customChatColorId != null && Array.isArray(customChatColors)) {
      const found = customChatColors.find((item) => item.id === bubbleColor.customChatColorId);
      const col = found?.color;
      if (col) {
        if (col.solid != null) {
          const hex = argbIntToHex(col.solid);
          return { isGradient: false, cssBg: hex, start: hex, end: hex, deg: 135 };
        }
        if (col.gradient) {
          const start = argbIntToHex(col.gradient.start);
          const end = argbIntToHex(col.gradient.end);
          const deg = ((270 - (col.gradient.angle || 0)) % 360 + 360) % 360;
          return {
            isGradient: true,
            cssBg: `linear-gradient(${deg}deg, ${start}, ${end})`,
            start,
            end,
            deg,
          };
        }
      }
    }
    return null;
  }

  function resolveActiveChatColor() {
    const convId = getActiveConversationId();
    if (!convId) return null;

    try {
      const state = window.reduxStore?.getState?.();
      if (state) {
        const conv = state.conversations?.conversationLookup?.[convId];
        const customColors = state.chatColors?.customChatColors || [];
        const defaultColor = state.account?.defaultBubbleColor;
        const spec =
          resolveBubbleColorSpec(conv?.bubbleColor, customColors) ||
          resolveBubbleColorSpec(defaultColor, customColors) ||
          resolveBubbleColorSpec({ bubbleColorPreset: 'ultramarine' }, customColors);
        if (spec) return spec;
      }
    } catch (_err) {}

    // DOM fallback: inspect inline --module-message__container-bg on outgoing bubbles
    const outgoing = document.querySelectorAll(
      '.Inbox__conversation-stack .module-message__container--outgoing'
    );
    const lastBubble = outgoing[outgoing.length - 1];
    if (lastBubble) {
      const rawBg = lastBubble.style.getPropertyValue('--module-message__container-bg')?.trim();
      if (rawBg) {
        const gradMatch = rawBg.match(
          /linear-gradient\(\s*([-0-9.]+)deg\s*,\s*(#[0-9a-fA-F]{6,8}|rgba?\([^)]+\))\s*,\s*(#[0-9a-fA-F]{6,8}|rgba?\([^)]+\))/i
        );
        if (gradMatch) {
          const start = parseCssColorToHex(gradMatch[2]) || '#179299';
          const end = parseCssColorToHex(gradMatch[3]) || start;
          return {
            isGradient: true,
            cssBg: `linear-gradient(${gradMatch[1]}deg, ${start}, ${end})`,
            start,
            end,
            deg: Number(gradMatch[1]) || 135,
          };
        }
        const solid = parseCssColorToHex(rawBg);
        if (solid) {
          return { isGradient: false, cssBg: solid, start: solid, end: solid, deg: 135 };
        }
      }
    }
    return null;
  }

  let lastChatColorSig = null;

  function syncActiveChatColor() {
    if (!document.body) return;
    const isDark = document.body.classList.contains('dark-theme');
    const resolved = resolveActiveChatColor();
    const sig = resolved
      ? `${isDark ? 'd' : 'l'}|${resolved.isGradient ? 'g' : 's'}|${resolved.cssBg}`
      : 'none';
    if (sig === lastChatColorSig) return;
    lastChatColorSig = sig;

    if (!resolved) {
      document.body.removeAttribute('data-ctp-chat-color');
      document.body.removeAttribute('data-ctp-chat-gradient');
      [
        '--ctp-chat-bg',
        '--ctp-chat-start',
        '--ctp-chat-end',
        '--ctp-chat-title-color',
        '--ctp-chat-title-gradient',
      ].forEach((prop) => document.body.style.removeProperty(prop));
      return;
    }

    const titleStart = ensureReadableTextHex(resolved.start, isDark);
    const titleEnd = ensureReadableTextHex(resolved.end, isDark);

    document.body.dataset.ctpChatColor = 'active';
    document.body.dataset.ctpChatGradient = resolved.isGradient ? 'true' : 'false';
    document.body.style.setProperty('--ctp-chat-bg', resolved.cssBg);
    document.body.style.setProperty('--ctp-chat-start', resolved.start);
    document.body.style.setProperty('--ctp-chat-end', resolved.end);
    document.body.style.setProperty('--ctp-chat-title-color', titleStart);
    document.body.style.setProperty(
      '--ctp-chat-title-gradient',
      `linear-gradient(105deg, ${titleStart}, ${titleEnd})`
    );
  }

  /* ------------------------------------------------------------------------
   * Custom Theme & Component Color Settings Page (Replaces Native "Theme" Row)
   * ------------------------------------------------------------------------ */
  const THEME_STORAGE_KEY = 'antenna-for-signal-theme-v1';
  const LEGACY_THEME_STORAGE_KEY = 'signal-catppuccin-theme-v1';
  const THEME_STYLE_ID = 'ctp-custom-theme-vars';

  const CTP_PALETTES = {
    light: [
      { id: 'rosewater', name: 'Rosewater', hex: '#dc8a78' },
      { id: 'flamingo', name: 'Flamingo', hex: '#dd7878' },
      { id: 'pink', name: 'Pink', hex: '#ea76cb' },
      { id: 'mauve', name: 'Mauve', hex: '#8839ef' },
      { id: 'red', name: 'Red', hex: '#d20f39' },
      { id: 'maroon', name: 'Maroon', hex: '#e64553' },
      { id: 'peach', name: 'Peach', hex: '#fe640b' },
      { id: 'yellow', name: 'Yellow', hex: '#df8e1d' },
      { id: 'green', name: 'Green', hex: '#40a02b' },
      { id: 'teal', name: 'Teal', hex: '#179299' },
      { id: 'sky', name: 'Sky', hex: '#04a5e5' },
      { id: 'sapphire', name: 'Sapphire', hex: '#209fb5' },
      { id: 'blue', name: 'Blue', hex: '#1e66f5' },
      { id: 'lavender', name: 'Lavender', hex: '#7287fd' },
      { id: 'text', name: 'Text', hex: '#4c4f69' },
      { id: 'subtext0', name: 'Subtext 0', hex: '#6c6f85' },
      { id: 'overlay0', name: 'Overlay 0', hex: '#9ca0b0' },
      { id: 'surface1', name: 'Surface 1', hex: '#bcc0cc' },
      { id: 'surface0', name: 'Surface 0', hex: '#ccd0da' },
      { id: 'base', name: 'Base', hex: '#eff1f5' },
      { id: 'mantle', name: 'Mantle', hex: '#e6e9ef' },
      { id: 'crust', name: 'Crust', hex: '#dce0e8' },
    ],
    dark: [
      { id: 'rosewater', name: 'Rosewater', hex: '#f5e0dc' },
      { id: 'flamingo', name: 'Flamingo', hex: '#f2cdcd' },
      { id: 'pink', name: 'Pink', hex: '#f5c2e7' },
      { id: 'mauve', name: 'Mauve', hex: '#cba6f7' },
      { id: 'red', name: 'Red', hex: '#f38ba8' },
      { id: 'maroon', name: 'Maroon', hex: '#eba0ac' },
      { id: 'peach', name: 'Peach', hex: '#fab387' },
      { id: 'yellow', name: 'Yellow', hex: '#f9e2af' },
      { id: 'green', name: 'Green', hex: '#a6e3a1' },
      { id: 'teal', name: 'Teal', hex: '#94e2d5' },
      { id: 'sky', name: 'Sky', hex: '#89dceb' },
      { id: 'sapphire', name: 'Sapphire', hex: '#74c7ec' },
      { id: 'blue', name: 'Blue', hex: '#89b4fa' },
      { id: 'lavender', name: 'Lavender', hex: '#b4befe' },
      { id: 'text', name: 'Text', hex: '#cdd6f4' },
      { id: 'subtext0', name: 'Subtext 0', hex: '#a6adc8' },
      { id: 'overlay0', name: 'Overlay 0', hex: '#6c7086' },
      { id: 'surface1', name: 'Surface 1', hex: '#45475a' },
      { id: 'surface0', name: 'Surface 0', hex: '#313244' },
      { id: 'base', name: 'Base', hex: '#1e1e2e' },
      { id: 'mantle', name: 'Mantle', hex: '#181825' },
      { id: 'crust', name: 'Crust', hex: '#11111b' },
    ],
  };

  const THEME_COMPONENT_GROUPS = [
    {
      title: 'Surfaces',
      items: [
        {
          key: 'base',
          label: 'App Background',
          desc: 'Main chat timeline & window canvas',
          defaults: { light: '#eff1f5', dark: '#1e1e2e' },
        },
        {
          key: 'mantle',
          label: 'Sidebar, Header & Composer',
          desc: 'Floating panels, menus & dialogs',
          defaults: { light: '#e6e9ef', dark: '#181825' },
        },
        {
          key: 'crust',
          label: 'Navigation Rail',
          desc: 'Far-left icon rail & media frames',
          defaults: { light: '#dce0e8', dark: '#11111b' },
        },
        {
          key: 'surface0',
          label: 'Elevated Cards & Controls',
          desc: 'Buttons, chips, toggles & inputs',
          defaults: { light: '#ccd0da', dark: '#313244' },
        },
      ],
    },
    {
      title: 'Text & Borders',
      items: [
        {
          key: 'text',
          label: 'Primary Text',
          desc: 'Message copy, labels & headings',
          defaults: { light: '#4c4f69', dark: '#cdd6f4' },
        },
        {
          key: 'subtext0',
          label: 'Secondary Text',
          desc: 'Timestamps, previews & descriptions',
          defaults: { light: '#6c6f85', dark: '#a6adc8' },
        },
        {
          key: 'border',
          label: 'Borders & Dividers',
          desc: 'Panel outlines & hairline separators',
          defaults: { light: '#4c4f69', dark: '#9399b2' },
        },
      ],
    },
    {
      title: 'Accents & Components',
      items: [
        {
          key: 'accent',
          label: 'Primary Accent',
          desc: 'Switches, badges, focus rings & default bubbles',
          defaults: { light: '#179299', dark: '#94e2d5' },
        },
        {
          key: 'navActive',
          label: 'Navigation Rail Active Tab',
          desc: 'Selected tab pill in the left rail',
          defaults: { light: '#8839ef', dark: '#cba6f7' },
        },
        {
          key: 'sidebarTitle',
          label: 'Sidebar Header Title',
          desc: 'Chats / Calls / Stories header text',
          defaults: { light: '#7287fd', dark: '#b4befe' },
        },
        {
          key: 'incomingBubble',
          label: 'Incoming Message Bubble',
          desc: 'Background of received message bubbles',
          defaults: { light: '#dce0e8', dark: '#313244' },
        },
        {
          key: 'reactions',
          label: 'Reactions Highlight',
          desc: 'Active reaction pills & quick-picker border',
          defaults: { light: '#ea76cb', dark: '#f5c2e7' },
        },
        {
          key: 'pinned',
          label: 'Pinned Messages Accent',
          desc: 'Floating pinned banner border & link',
          defaults: { light: '#fe640b', dark: '#fab387' },
        },
      ],
    },
  ];

  const VALID_COMPONENT_KEYS = new Set(
    THEME_COMPONENT_GROUPS.flatMap((g) => g.items.map((item) => item.key))
  );

  function normalizeHex(raw) {
    if (typeof raw !== 'string') return null;
    let s = raw.trim();
    if (!s.startsWith('#')) s = `#${s}`;
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(s)) return null;
    return s.toLowerCase();
  }

  function loadThemeConfig() {
    const fallback = { light: {}, dark: {} };
    try {
      const raw = readStorageWithMigration(THEME_STORAGE_KEY, LEGACY_THEME_STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      const out = { light: {}, dark: {} };
      ['light', 'dark'].forEach((mode) => {
        const src = parsed?.[mode];
        if (src && typeof src === 'object') {
          Object.keys(src).forEach((k) => {
            if (!VALID_COMPONENT_KEYS.has(k)) return;
            const hex = normalizeHex(src[k]);
            if (hex) out[mode][k] = hex;
          });
        }
      });
      return out;
    } catch (_err) {
      return fallback;
    }
  }

  function saveThemeConfig(cfg) {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(cfg));
    } catch (_err) {}
  }

  function shiftHexLightness(hex, deltaL) {
    const rgb = hexToRgb(hex);
    if (!rgb) return hex;
    const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    return hslToHex(h, s, Math.max(0.08, Math.min(0.94, l + deltaL)));
  }

  function getComponentSurfaceShade(hex, isDark) {
    const rgb = hexToRgb(hex);
    if (!rgb) return hex;
    const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    if (isDark) {
      return hslToHex(h, Math.min(1, s * 0.85), Math.max(0.24, Math.min(0.42, l * 0.56)));
    }
    return hslToHex(h, s, Math.min(0.42, l));
  }

  function buildThemeCssRulesForMode(mode, overrides) {
    const entries = Object.entries(overrides || {});
    if (entries.length === 0) return '';
    const isDark = mode === 'dark';
    const decls = [];

    for (const [key, hex] of entries) {
      const rgb = hexToRgb(hex);
      const rgbStr = rgb ? `${rgb.r} ${rgb.g} ${rgb.b}` : null;
      switch (key) {
        case 'base':
          decls.push(`--ctp-base: ${hex};`);
          break;
        case 'mantle':
          decls.push(`--ctp-mantle: ${hex};`);
          if (!isDark) {
            decls.push(`--axo-color-surface-card: ${hex};`);
          }
          break;
        case 'crust':
          decls.push(`--ctp-crust: ${hex};`);
          break;
        case 'surface0': {
          const surface1 = shiftHexLightness(hex, isDark ? 0.06 : -0.05);
          const surface2 = shiftHexLightness(hex, isDark ? 0.12 : -0.1);
          decls.push(`--ctp-surface0: ${hex};`);
          decls.push(`--ctp-surface1: ${surface1};`);
          decls.push(`--ctp-surface2: ${surface2};`);
          if (isDark) {
            decls.push(`--axo-color-surface-card: ${hex};`);
          }
          decls.push(`--axo-color-fill-control: ${isDark && rgbStr ? `rgb(${rgbStr} / 0.72)` : hex};`);
          break;
        }
        case 'text':
          decls.push(`--ctp-text: ${hex};`);
          break;
        case 'subtext0': {
          const subtext1 = shiftHexLightness(hex, isDark ? 0.07 : -0.06);
          const overlay1 = shiftHexLightness(hex, isDark ? -0.1 : 0.1);
          const overlay0 = shiftHexLightness(hex, isDark ? -0.16 : 0.16);
          decls.push(`--ctp-subtext0: ${hex};`);
          decls.push(`--ctp-subtext1: ${subtext1};`);
          decls.push(`--ctp-overlay1: ${overlay1};`);
          decls.push(`--ctp-overlay0: ${overlay0};`);
          break;
        }
        case 'border':
          if (rgbStr) {
            decls.push(`--axo-color-border-primary: rgb(${rgbStr} / ${isDark ? '0.22' : '0.18'});`);
            decls.push(`--axo-color-border-secondary: rgb(${rgbStr} / ${isDark ? '0.32' : '0.28'});`);
          }
          break;
        case 'accent': {
          const surface = getComponentSurfaceShade(hex, isDark);
          const surfacePressed = shiftHexLightness(surface, isDark ? 0.06 : -0.05);
          const pressed = shiftHexLightness(hex, isDark ? 0.06 : -0.05);
          decls.push(`--ctp-accent: ${hex};`);
          decls.push(`--ctp-accent-pressed: ${pressed};`);
          decls.push(`--ctp-accent-surface: ${surface};`);
          decls.push(`--ctp-accent-surface-pressed: ${surfacePressed};`);
          decls.push(`--axo-color-fill-accent-bright: ${hex};`);
          decls.push(`--axo-color-fill-accent-bright-pressed: ${pressed};`);
          break;
        }
        case 'navActive':
          decls.push(`--ctp-nav-active: ${hex};`);
          if (rgbStr) {
            decls.push(`--ctp-nav-active-tint: rgb(${rgbStr} / ${isDark ? '0.25' : '0.22'});`);
          }
          break;
        case 'sidebarTitle':
          decls.push(`--ctp-sidebar-title: ${hex};`);
          break;
        case 'incomingBubble':
          decls.push(`--ctp-incoming-bg: ${hex};`);
          break;
        case 'reactions':
          decls.push(`--ctp-reactions-accent: ${hex};`);
          if (rgbStr) {
            decls.push(`--ctp-reactions-tint: rgb(${rgbStr} / 0.16);`);
            decls.push(`--ctp-reactions-tint-pressed: rgb(${rgbStr} / 0.24);`);
          }
          break;
        case 'pinned':
          decls.push(`--ctp-pinned-accent: ${hex};`);
          break;
      }
    }

    if (decls.length === 0) return '';
    const selector =
      mode === 'light'
        ? 'html body.light-theme.light-theme'
        : 'html body.dark-theme.dark-theme';
    return `${selector} {\n  ${decls.join('\n  ')}\n}`;
  }

  let lastThemeCssText = null;

  function applyCustomThemeOverrides() {
    const cfg = loadThemeConfig();
    const cssText = [
      buildThemeCssRulesForMode('light', cfg.light),
      buildThemeCssRulesForMode('dark', cfg.dark),
    ]
      .filter(Boolean)
      .join('\n');

    if (cssText === lastThemeCssText) return;
    lastThemeCssText = cssText;

    let styleEl = document.getElementById(THEME_STYLE_ID);
    if (!cssText) {
      if (styleEl) styleEl.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = THEME_STYLE_ID;
      (document.head || document.documentElement).appendChild(styleEl);
    }
    styleEl.textContent = cssText;
  }

  // Apply immediately on preload evaluation before body renders
  applyCustomThemeOverrides();

  function getActiveDisplayMode() {
    if (document.body?.classList.contains('light-theme')) return 'light';
    if (document.body?.classList.contains('dark-theme')) return 'dark';
    return window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light';
  }

  function findThemeSelectProps(rowEl) {
    let fiber = getFiber(rowEl);
    let depth = 0;
    while (fiber && depth < 14) {
      const props = fiber.memoizedProps;
      if (
        props &&
        props.symbol === 'contrast' &&
        Array.isArray(props.options) &&
        props.options.some((opt) => opt.value === 'system')
      ) {
        return props;
      }
      fiber = fiber.return;
      depth += 1;
    }
    return null;
  }

  function findNativeThemeRow() {
    const items = document.querySelectorAll('.Preferences .axo-item-root');
    for (const item of items) {
      if (item.classList.contains('ctp-theme-nav-row')) continue;
      const props = findThemeSelectProps(item);
      if (props) return { rowEl: item, props };
    }
    return null;
  }

  function getSignalThemeSetting() {
    const found = findNativeThemeRow();
    if (found?.props?.value) return found.props.value;
    try {
      const stateTheme = window.reduxStore?.getState?.()?.user?.theme;
      if (stateTheme === 'light' || stateTheme === 'dark') {
        return stateTheme;
      }
    } catch (_err) {}
    return 'system';
  }

  async function setSignalThemeSetting(nextValue) {
    const found = findNativeThemeRow();
    if (found && typeof found.props?.onValueChange === 'function') {
      found.props.onValueChange(nextValue);
      return;
    }
    try {
      if (typeof window.Events?.setThemeSetting === 'function') {
        await window.Events.setThemeSetting(nextValue);
      }
      if (window.reduxActions?.user?.userChanged) {
        const effective =
          nextValue === 'system' ? getActiveDisplayMode() : nextValue;
        window.reduxActions.user.userChanged({ theme: effective });
      }
    } catch (_err) {}
  }

  let themeEditorMode = null;
  let themeExpandedKey = null;

  function buildPresetColors(
    base,
    mantle,
    crust,
    surface0,
    text,
    subtext0,
    border,
    accent,
    navActive,
    sidebarTitle,
    incomingBubble,
    reactions,
    pinned
  ) {
    return {
      base,
      mantle,
      crust,
      surface0,
      text,
      subtext0,
      border,
      accent,
      navActive,
      sidebarTitle,
      incomingBubble,
      reactions,
      pinned,
    };
  }

  const THEME_PRESETS = {
    dark: [
      {
        id: 'mocha',
        name: 'Catppuccin Mocha',
        tag: 'Default',
        colors: {},
      },
      {
        id: 'macchiato',
        name: 'Catppuccin Macchiato',
        tag: 'Catppuccin',
        colors: buildPresetColors(
          '#24273a',
          '#1e2030',
          '#181926',
          '#363a4f',
          '#cad3f5',
          '#a5adcb',
          '#939ab7',
          '#8bd5ca',
          '#c6a0f6',
          '#b7bdf8',
          '#363a4f',
          '#f5bde6',
          '#f5a97f'
        ),
      },
      {
        id: 'frappe',
        name: 'Catppuccin Frappé',
        tag: 'Catppuccin',
        colors: buildPresetColors(
          '#303446',
          '#292c3c',
          '#232634',
          '#414559',
          '#c6d0f5',
          '#a5adce',
          '#949cbb',
          '#81c8be',
          '#ca9ee6',
          '#babbf1',
          '#414559',
          '#f4b8e4',
          '#ef9f76'
        ),
      },
      {
        id: 'signal-dark',
        name: 'Signal Default',
        tag: 'Shipped',
        colors: buildPresetColors(
          '#191919',
          '#1e1e1e',
          '#141414',
          '#2c2c2c',
          '#e9e9e9',
          '#a0a0a0',
          '#8a8a8a',
          '#3b45fd',
          '#6191f3',
          '#e9e9e9',
          '#323232',
          '#6191f3',
          '#6191f3'
        ),
      },
      {
        id: 'adwaita-dark',
        name: 'Adwaita Dark',
        tag: 'GNOME',
        colors: buildPresetColors(
          '#1e1e1e',
          '#242424',
          '#181818',
          '#303030',
          '#ffffff',
          '#9a9996',
          '#77767b',
          '#3584e4',
          '#62a0ea',
          '#99c1f1',
          '#303030',
          '#dc8add',
          '#ffa348'
        ),
      },
      {
        id: 'nord',
        name: 'Nord',
        tag: 'Community',
        colors: buildPresetColors(
          '#2e3440',
          '#272c36',
          '#21252d',
          '#3b4252',
          '#eceff4',
          '#d8dee9',
          '#4c566a',
          '#88c0d0',
          '#81a1c1',
          '#8fbcbb',
          '#3b4252',
          '#b48ead',
          '#d08770'
        ),
      },
      {
        id: 'dracula',
        name: 'Dracula',
        tag: 'Community',
        colors: buildPresetColors(
          '#282a36',
          '#21222c',
          '#191a21',
          '#44475a',
          '#f8f8f2',
          '#a6adc8',
          '#6272a4',
          '#bd93f9',
          '#ff79c6',
          '#8be9fd',
          '#44475a',
          '#ff79c6',
          '#ffb86c'
        ),
      },
      {
        id: 'tokyo-night',
        name: 'Tokyo Night',
        tag: 'Community',
        colors: buildPresetColors(
          '#1a1b26',
          '#16161e',
          '#13141c',
          '#292e42',
          '#c0caf5',
          '#9aa5ce',
          '#565f89',
          '#7aa2f7',
          '#bb9af7',
          '#7dcfff',
          '#292e42',
          '#f7768e',
          '#ff9e64'
        ),
      },
      {
        id: 'gruvbox-dark',
        name: 'Gruvbox Dark',
        tag: 'Community',
        colors: buildPresetColors(
          '#282828',
          '#1d2021',
          '#161819',
          '#3c3836',
          '#ebdbb2',
          '#bdae93',
          '#7c6f64',
          '#83a598',
          '#d3869b',
          '#fabd2f',
          '#3c3836',
          '#d3869b',
          '#fe8019'
        ),
      },
      {
        id: 'rose-pine',
        name: 'Rosé Pine',
        tag: 'Community',
        colors: buildPresetColors(
          '#191724',
          '#1f1d2e',
          '#14121d',
          '#26233a',
          '#e0def4',
          '#908caa',
          '#6e6a86',
          '#9ccfd8',
          '#c4a7e7',
          '#ebbcba',
          '#26233a',
          '#eb6f92',
          '#f6c177'
        ),
      },
      {
        id: 'kanagawa',
        name: 'Kanagawa',
        tag: 'Community',
        colors: buildPresetColors(
          '#1f1f28',
          '#181820',
          '#16161d',
          '#2a2a37',
          '#dcd7ba',
          '#a6a69c',
          '#54546d',
          '#7e9cd8',
          '#957fb8',
          '#7fb4ca',
          '#2a2a37',
          '#d27e99',
          '#ffa066'
        ),
      },
      {
        id: 'one-dark',
        name: 'One Dark',
        tag: 'Community',
        colors: buildPresetColors(
          '#282c34',
          '#21252b',
          '#1b1e23',
          '#353b45',
          '#abb2bf',
          '#828997',
          '#5c6370',
          '#61afef',
          '#c678dd',
          '#56b6c2',
          '#353b45',
          '#e06c75',
          '#d19a66'
        ),
      },
    ],
    light: [
      {
        id: 'latte',
        name: 'Catppuccin Latte',
        tag: 'Default',
        colors: {},
      },
      {
        id: 'signal-light',
        name: 'Signal Default',
        tag: 'Shipped',
        colors: buildPresetColors(
          '#fafafa',
          '#f5f5f5',
          '#f0f0f0',
          '#e6e6e6',
          '#1b1b1b',
          '#5e5e5e',
          '#6b6b6b',
          '#3b45fd',
          '#3b45fd',
          '#1b1b1b',
          '#ebebeb',
          '#3b45fd',
          '#3b45fd'
        ),
      },
      {
        id: 'adwaita-light',
        name: 'Adwaita Light',
        tag: 'GNOME',
        colors: buildPresetColors(
          '#fafafa',
          '#f2f2f2',
          '#e6e6e6',
          '#dfdfdf',
          '#2e3436',
          '#5e5c64',
          '#77767b',
          '#1c71d8',
          '#3584e4',
          '#1c71d8',
          '#e6e6e6',
          '#9141ac',
          '#e66100'
        ),
      },
      {
        id: 'rose-pine-dawn',
        name: 'Rosé Pine Dawn',
        tag: 'Community',
        colors: buildPresetColors(
          '#faf4ed',
          '#fffaf3',
          '#f2e9e1',
          '#dfdad9',
          '#575279',
          '#797593',
          '#9893a5',
          '#286983',
          '#907aa9',
          '#d7827e',
          '#f2e9e1',
          '#b4637a',
          '#ea9d34'
        ),
      },
      {
        id: 'nord-light',
        name: 'Nord Light',
        tag: 'Community',
        colors: buildPresetColors(
          '#eceff4',
          '#e5e9f0',
          '#d8dee9',
          '#cfd6e3',
          '#2e3440',
          '#4c566a',
          '#6b778f',
          '#5e81ac',
          '#81a1c1',
          '#5e81ac',
          '#d8dee9',
          '#b48ead',
          '#d08770'
        ),
      },
      {
        id: 'tokyo-night-day',
        name: 'Tokyo Night Day',
        tag: 'Community',
        colors: buildPresetColors(
          '#e1e2e7',
          '#d5d6db',
          '#c8c9d0',
          '#c4c8da',
          '#3760bf',
          '#6172b0',
          '#848cb5',
          '#2e7de9',
          '#7847bd',
          '#007197',
          '#d0d3df',
          '#f52a65',
          '#b15c00'
        ),
      },
      {
        id: 'gruvbox-light',
        name: 'Gruvbox Light',
        tag: 'Community',
        colors: buildPresetColors(
          '#fbf1c7',
          '#f2e5bc',
          '#ebdbb2',
          '#d5c4a1',
          '#3c3836',
          '#665c54',
          '#928374',
          '#076678',
          '#8f3f71',
          '#b57614',
          '#ebdbb2',
          '#8f3f71',
          '#af3a03'
        ),
      },
      {
        id: 'solarized-light',
        name: 'Solarized Light',
        tag: 'Community',
        colors: buildPresetColors(
          '#fdf6e3',
          '#eee8d5',
          '#e4ddc8',
          '#dfd8c3',
          '#586e75',
          '#839496',
          '#93a1a1',
          '#2aa198',
          '#6c71c4',
          '#268bd2',
          '#eee8d5',
          '#d33682',
          '#cb4b16'
        ),
      },
    ],
  };

  const CATPPUCCIN_HEX_TO_NAME = {
    // Latte
    '#dc8a78': { name: 'Rosewater', flavor: 'Latte' },
    '#dd7878': { name: 'Flamingo', flavor: 'Latte' },
    '#ea76cb': { name: 'Pink', flavor: 'Latte' },
    '#8839ef': { name: 'Mauve', flavor: 'Latte' },
    '#d20f39': { name: 'Red', flavor: 'Latte' },
    '#e64553': { name: 'Maroon', flavor: 'Latte' },
    '#fe640b': { name: 'Peach', flavor: 'Latte' },
    '#df8e1d': { name: 'Yellow', flavor: 'Latte' },
    '#40a02b': { name: 'Green', flavor: 'Latte' },
    '#179299': { name: 'Teal', flavor: 'Latte' },
    '#04a5e5': { name: 'Sky', flavor: 'Latte' },
    '#209fb5': { name: 'Sapphire', flavor: 'Latte' },
    '#1e66f5': { name: 'Blue', flavor: 'Latte' },
    '#7287fd': { name: 'Lavender', flavor: 'Latte' },
    '#4c4f69': { name: 'Text', flavor: 'Latte' },
    '#5c5f77': { name: 'Subtext 1', flavor: 'Latte' },
    '#6c6f85': { name: 'Subtext 0', flavor: 'Latte' },
    '#7c7f93': { name: 'Overlay 2', flavor: 'Latte' },
    '#8c8fa1': { name: 'Overlay 1', flavor: 'Latte' },
    '#9ca0b0': { name: 'Overlay 0', flavor: 'Latte' },
    '#acb0be': { name: 'Surface 2', flavor: 'Latte' },
    '#bcc0cc': { name: 'Surface 1', flavor: 'Latte' },
    '#ccd0da': { name: 'Surface 0', flavor: 'Latte' },
    '#eff1f5': { name: 'Base', flavor: 'Latte' },
    '#e6e9ef': { name: 'Mantle', flavor: 'Latte' },
    '#dce0e8': { name: 'Crust', flavor: 'Latte' },
    // Frappé
    '#f2d5cf': { name: 'Rosewater', flavor: 'Frappé' },
    '#eebebe': { name: 'Flamingo', flavor: 'Frappé' },
    '#f4b8e4': { name: 'Pink', flavor: 'Frappé' },
    '#ca9ee6': { name: 'Mauve', flavor: 'Frappé' },
    '#e78284': { name: 'Red', flavor: 'Frappé' },
    '#ea999c': { name: 'Maroon', flavor: 'Frappé' },
    '#ef9f76': { name: 'Peach', flavor: 'Frappé' },
    '#e5c890': { name: 'Yellow', flavor: 'Frappé' },
    '#a6d189': { name: 'Green', flavor: 'Frappé' },
    '#81c8be': { name: 'Teal', flavor: 'Frappé' },
    '#99d1db': { name: 'Sky', flavor: 'Frappé' },
    '#85c1dc': { name: 'Sapphire', flavor: 'Frappé' },
    '#8caaee': { name: 'Blue', flavor: 'Frappé' },
    '#babbf1': { name: 'Lavender', flavor: 'Frappé' },
    '#c6d0f5': { name: 'Text', flavor: 'Frappé' },
    '#b5bfe2': { name: 'Subtext 1', flavor: 'Frappé' },
    '#a5adce': { name: 'Subtext 0', flavor: 'Frappé' },
    '#949cbb': { name: 'Overlay 2', flavor: 'Frappé' },
    '#838ba7': { name: 'Overlay 1', flavor: 'Frappé' },
    '#737994': { name: 'Overlay 0', flavor: 'Frappé' },
    '#626880': { name: 'Surface 2', flavor: 'Frappé' },
    '#51576d': { name: 'Surface 1', flavor: 'Frappé' },
    '#414559': { name: 'Surface 0', flavor: 'Frappé' },
    '#303446': { name: 'Base', flavor: 'Frappé' },
    '#292c3c': { name: 'Mantle', flavor: 'Frappé' },
    '#232634': { name: 'Crust', flavor: 'Frappé' },
    // Macchiato
    '#f4dbd6': { name: 'Rosewater', flavor: 'Macchiato' },
    '#f0c6c6': { name: 'Flamingo', flavor: 'Macchiato' },
    '#f5bde6': { name: 'Pink', flavor: 'Macchiato' },
    '#c6a0f6': { name: 'Mauve', flavor: 'Macchiato' },
    '#ed8796': { name: 'Red', flavor: 'Macchiato' },
    '#ee99a0': { name: 'Maroon', flavor: 'Macchiato' },
    '#f5a97f': { name: 'Peach', flavor: 'Macchiato' },
    '#eed49f': { name: 'Yellow', flavor: 'Macchiato' },
    '#a6da95': { name: 'Green', flavor: 'Macchiato' },
    '#8bd5ca': { name: 'Teal', flavor: 'Macchiato' },
    '#91d7e3': { name: 'Sky', flavor: 'Macchiato' },
    '#7dc4e4': { name: 'Sapphire', flavor: 'Macchiato' },
    '#8aadf4': { name: 'Blue', flavor: 'Macchiato' },
    '#b7bdf8': { name: 'Lavender', flavor: 'Macchiato' },
    '#cad3f5': { name: 'Text', flavor: 'Macchiato' },
    '#b8c0e0': { name: 'Subtext 1', flavor: 'Macchiato' },
    '#a5adcb': { name: 'Subtext 0', flavor: 'Macchiato' },
    '#939ab7': { name: 'Overlay 2', flavor: 'Macchiato' },
    '#8087a2': { name: 'Overlay 1', flavor: 'Macchiato' },
    '#6e738d': { name: 'Overlay 0', flavor: 'Macchiato' },
    '#5b6078': { name: 'Surface 2', flavor: 'Macchiato' },
    '#494d64': { name: 'Surface 1', flavor: 'Macchiato' },
    '#363a4f': { name: 'Surface 0', flavor: 'Macchiato' },
    '#24273a': { name: 'Base', flavor: 'Macchiato' },
    '#1e2030': { name: 'Mantle', flavor: 'Macchiato' },
    '#181926': { name: 'Crust', flavor: 'Macchiato' },
    // Mocha
    '#f5e0dc': { name: 'Rosewater', flavor: 'Mocha' },
    '#f2cdcd': { name: 'Flamingo', flavor: 'Mocha' },
    '#f5c2e7': { name: 'Pink', flavor: 'Mocha' },
    '#cba6f7': { name: 'Mauve', flavor: 'Mocha' },
    '#f38ba8': { name: 'Red', flavor: 'Mocha' },
    '#eba0ac': { name: 'Maroon', flavor: 'Mocha' },
    '#fab387': { name: 'Peach', flavor: 'Mocha' },
    '#f9e2af': { name: 'Yellow', flavor: 'Mocha' },
    '#a6e3a1': { name: 'Green', flavor: 'Mocha' },
    '#94e2d5': { name: 'Teal', flavor: 'Mocha' },
    '#89dceb': { name: 'Sky', flavor: 'Mocha' },
    '#74c7ec': { name: 'Sapphire', flavor: 'Mocha' },
    '#89b4fa': { name: 'Blue', flavor: 'Mocha' },
    '#b4befe': { name: 'Lavender', flavor: 'Mocha' },
    '#cdd6f4': { name: 'Text', flavor: 'Mocha' },
    '#bac2de': { name: 'Subtext 1', flavor: 'Mocha' },
    '#a6adc8': { name: 'Subtext 0', flavor: 'Mocha' },
    '#9399b2': { name: 'Overlay 2', flavor: 'Mocha' },
    '#7f849c': { name: 'Overlay 1', flavor: 'Mocha' },
    '#6c7086': { name: 'Overlay 0', flavor: 'Mocha' },
    '#585b70': { name: 'Surface 2', flavor: 'Mocha' },
    '#45475a': { name: 'Surface 1', flavor: 'Mocha' },
    '#313244': { name: 'Surface 0', flavor: 'Mocha' },
    '#1e1e2e': { name: 'Base', flavor: 'Mocha' },
    '#181825': { name: 'Mantle', flavor: 'Mocha' },
    '#11111b': { name: 'Crust', flavor: 'Mocha' },
  };

  function getCatppuccinColorInfo(hex) {
    if (typeof hex !== 'string') return null;
    return CATPPUCCIN_HEX_TO_NAME[hex.toLowerCase()] || null;
  }

  function updateColorBadge(badgeEl, hex) {
    if (!badgeEl) return;
    const info = getCatppuccinColorInfo(hex);
    if (info) {
      badgeEl.textContent = info.name;
      badgeEl.title = `${info.flavor} ${info.name} (${hex.toUpperCase()})`;
      badgeEl.classList.remove('ctp-theme-item__hex--hex');
    } else {
      badgeEl.textContent = hex.toUpperCase();
      badgeEl.title = `Custom color (${hex.toUpperCase()})`;
      badgeEl.classList.add('ctp-theme-item__hex--hex');
    }
  }

  function getEffectiveComponentHex(cfg, mode, item) {
    return cfg?.[mode]?.[item.key] || item.defaults[mode];
  }

  function getPresetComponentHex(preset, mode, item) {
    return preset?.colors?.[item.key] || item.defaults[mode];
  }

  function findMatchingThemePreset(cfg, mode) {
    const presets = THEME_PRESETS[mode] || [];
    const allItems = THEME_COMPONENT_GROUPS.flatMap((g) => g.items);
    return (
      presets.find((preset) =>
        allItems.every(
          (item) => getEffectiveComponentHex(cfg, mode, item) === getPresetComponentHex(preset, mode, item)
        )
      ) || null
    );
  }

  function applyThemePreset(mode, preset) {
    const nextCfg = loadThemeConfig();
    nextCfg[mode] = preset?.colors ? { ...preset.colors } : {};
    saveThemeConfig(nextCfg);
    applyCustomThemeOverrides();
    const navRow = document.querySelector('.ctp-theme-nav-row');
    if (navRow) updateThemeNavRowSummary(navRow);
  }

  function updateThemeNavRowSummary(navRow) {
    if (!navRow) return;
    const setting = getSignalThemeSetting();
    const activeMode = getActiveDisplayMode();
    const cfg = loadThemeConfig();
    const activeCount = Object.keys(cfg[activeMode] || {}).length;
    const matchedPreset = findMatchingThemePreset(cfg, activeMode);

    const syncLabel = setting === 'system' ? 'System' : 'Manual';
    const schemeLabel = matchedPreset
      ? matchedPreset.name
      : `${activeMode === 'dark' ? 'Dark' : 'Light'} \u00b7 ${activeCount} custom`;
    const summary = `${syncLabel} \u00b7 ${schemeLabel}`;

    const valEl = navRow.querySelector('.ctp-theme-nav-row__value');
    if (valEl && valEl.textContent !== summary) {
      valEl.textContent = summary;
    }

    const dots = navRow.querySelectorAll('.ctp-theme-nav-row__dot');
    const previewKeys = ['base', 'mantle', 'accent'];
    const allItems = THEME_COMPONENT_GROUPS.flatMap((g) => g.items);
    previewKeys.forEach((k, idx) => {
      const dot = dots[idx];
      const item = allItems.find((i) => i.key === k);
      if (dot && item) {
        dot.style.backgroundColor = getEffectiveComponentHex(cfg, activeMode, item);
      }
    });
  }

  function closeThemePage(animateBack = true) {
    const root = getSettingsRoot();
    if (!root) return;
    const page = root.querySelector(':scope > .ctp-theme-page');
    root.classList.remove('ctp-theme-page-open');

    if (page) {
      if (animateBack && !prefersReducedMotion()) {
        const ghost = page.cloneNode(true);
        stripIdsAndMuteMedia(ghost);
        ghost.classList.remove('ctp-settings-in-forward');
        ghost.classList.add('ctp-settings-exit-ghost', 'ctp-settings-out-back');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.setAttribute('inert', '');
        ghost.style.top = '0';
        ghost.style.inset = '0';
        page.remove();
        root.appendChild(ghost);
        setTimeout(() => ghost.remove(), 210);
      } else {
        page.remove();
      }
    }

    if (animateBack && !prefersReducedMotion()) {
      const parts = getSettingsParts(root);
      if (parts.bodyEl) {
        parts.bodyEl.classList.remove(...SETTINGS_IN_CLASSES);
        void parts.bodyEl.offsetWidth;
        parts.bodyEl.classList.add('ctp-settings-in-back');
      }
      if (parts.headerEl) {
        parts.headerEl.classList.remove(...SETTINGS_IN_CLASSES);
        void parts.headerEl.offsetWidth;
        parts.headerEl.classList.add('ctp-settings-in-back');
      }
    }
    syncThemeSettingsEntry();
  }

  function createContrastSvg() {
    const svg = svgEl('svg', {
      viewBox: '0 0 24 24',
      width: '20',
      height: '20',
      fill: 'none',
      class: 'ctp-theme-icon',
      'aria-hidden': 'true',
    });
    svg.append(
      svgEl('circle', { cx: '12', cy: '12', r: '9', stroke: 'currentColor', 'stroke-width': '1.8' }),
      svgEl('path', { d: 'M12 3a9 9 0 0 0 0 18V3z', fill: 'currentColor' })
    );
    return svg;
  }

  function createBackArrowSvg() {
    const svg = svgEl('svg', {
      viewBox: '0 0 24 24',
      width: '18',
      height: '18',
      fill: 'none',
      'aria-hidden': 'true',
    });
    svg.append(
      svgEl('path', {
        d: 'M15 18l-6-6 6-6',
        stroke: 'currentColor',
        'stroke-width': '2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      })
    );
    return svg;
  }

  function createChevronRightSvg() {
    const svg = svgEl('svg', {
      viewBox: '0 0 16 16',
      width: '14',
      height: '14',
      fill: 'none',
      'aria-hidden': 'true',
    });
    svg.append(
      svgEl('path', {
        d: 'M6 3.5L10.5 8L6 12.5',
        stroke: 'currentColor',
        'stroke-width': '1.6',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      })
    );
    return svg;
  }

  function renderThemePageContents(pageEl) {
    const cfg = loadThemeConfig();
    const signalSetting = getSignalThemeSetting();
    const systemSync = signalSetting === 'system';
    const activeDisplayMode = getActiveDisplayMode();
    if (!themeEditorMode) {
      themeEditorMode = activeDisplayMode;
    }
    const mode = themeEditorMode;
    const modeOverrides = cfg[mode] || {};
    const overrideCount = Object.keys(modeOverrides).length;

    const header = document.createElement('header');
    header.className = 'ctp-theme-page__header';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'ctp-theme-page__back';
    backBtn.setAttribute('aria-label', 'Back to Appearance');
    backBtn.appendChild(createBackArrowSvg());
    backBtn.addEventListener('click', () => closeThemePage(true));

    const title = document.createElement('h1');
    title.className = 'ctp-theme-page__title';
    title.textContent = 'Theme';

    const activePreset = findMatchingThemePreset(cfg, mode);
    const activeDisplayPreset = findMatchingThemePreset(cfg, activeDisplayMode);
    const activeDisplayLabel = activeDisplayPreset
      ? activeDisplayPreset.name
      : activeDisplayMode === 'dark'
        ? 'Custom Dark'
        : 'Custom Light';

    const resetModeBtn = document.createElement('button');
    resetModeBtn.type = 'button';
    resetModeBtn.className = 'ctp-theme-page__reset-btn';
    resetModeBtn.textContent = `Reset ${mode === 'dark' ? 'Dark' : 'Light'}`;
    resetModeBtn.hidden = overrideCount === 0;
    resetModeBtn.addEventListener('click', () => {
      const nextCfg = loadThemeConfig();
      nextCfg[mode] = {};
      saveThemeConfig(nextCfg);
      applyCustomThemeOverrides();
      const navRow = document.querySelector('.ctp-theme-nav-row');
      if (navRow) updateThemeNavRowSummary(navRow);
      renderThemePageContents(pageEl);
    });

    header.append(backBtn, title, resetModeBtn);

    const scroll = document.createElement('main');
    scroll.className = 'ctp-theme-page__scroll';

    const inner = document.createElement('div');
    inner.className = 'ctp-theme-page__inner';

    // 1. System Sync & Palette Mode Card
    const syncCard = document.createElement('section');
    syncCard.className = 'ctp-theme-card';

    const syncRow = document.createElement('div');
    syncRow.className = 'ctp-theme-sync-row';

    const syncText = document.createElement('div');
    syncText.className = 'ctp-theme-sync-row__text';

    const syncTitle = document.createElement('div');
    syncTitle.className = 'ctp-theme-sync-row__title';
    syncTitle.textContent = 'Sync with system theme';

    const syncDesc = document.createElement('div');
    syncDesc.className = 'ctp-theme-sync-row__desc';
    syncDesc.textContent = systemSync
      ? `Following OS preference (${activeDisplayLabel})`
      : `Manual mode (${activeDisplayLabel})`;

    syncText.append(syncTitle, syncDesc);

    const switchBtn = document.createElement('button');
    switchBtn.type = 'button';
    switchBtn.role = 'switch';
    switchBtn.setAttribute('aria-checked', String(systemSync));
    switchBtn.setAttribute('aria-label', 'Sync with system theme');
    switchBtn.className = `ctp-theme-switch${systemSync ? ' ctp-theme-switch--checked' : ''}`;
    const thumb = document.createElement('span');
    thumb.className = 'ctp-theme-switch__thumb';
    switchBtn.appendChild(thumb);

    switchBtn.addEventListener('click', async () => {
      const nextSetting = systemSync ? activeDisplayMode : 'system';
      await setSignalThemeSetting(nextSetting);
      setTimeout(() => {
        if (nextSetting === 'system') {
          themeEditorMode = getActiveDisplayMode();
        }
        renderThemePageContents(pageEl);
      }, 40);
    });

    syncRow.append(syncText, switchBtn);

    // Mode / Palette selector
    const modeRow = document.createElement('div');
    modeRow.className = 'ctp-theme-mode-row';

    const modeLabel = document.createElement('div');
    modeLabel.className = 'ctp-theme-mode-row__label';
    modeLabel.textContent = systemSync ? 'Editing Mode' : 'Active Mode';

    const segmented = document.createElement('div');
    segmented.className = 'ctp-theme-segmented';

    [
      { id: 'light', name: 'Light' },
      { id: 'dark', name: 'Dark' },
    ].forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = mode === opt.id;
      const isLive = activeDisplayMode === opt.id;
      btn.className = `ctp-theme-segmented__btn${isSelected ? ' ctp-theme-segmented__btn--selected' : ''}`;
      btn.textContent = opt.name;
      if (systemSync && isLive) {
        const badge = document.createElement('span');
        badge.className = 'ctp-theme-live-pill';
        badge.textContent = 'Active';
        btn.appendChild(badge);
      }
      btn.addEventListener('click', async () => {
        themeEditorMode = opt.id;
        if (!systemSync) {
          await setSignalThemeSetting(opt.id);
        }
        setTimeout(() => renderThemePageContents(pageEl), 40);
      });
      segmented.appendChild(btn);
    });

    modeRow.append(modeLabel, segmented);
    syncCard.append(syncRow, modeRow);
    inner.appendChild(syncCard);

    // 2. One-Click Color Scheme Presets
    const presetsSection = document.createElement('section');
    presetsSection.className = 'ctp-theme-group';

    const presetsTitle = document.createElement('h2');
    presetsTitle.className = 'ctp-theme-group__title';
    presetsTitle.textContent = `${mode === 'dark' ? 'Dark' : 'Light'} Color Schemes`;
    presetsSection.appendChild(presetsTitle);

    const presetsGrid = document.createElement('div');
    presetsGrid.className = 'ctp-theme-presets-grid';

    const allItems = THEME_COMPONENT_GROUPS.flatMap((g) => g.items);
    const byKey = new Map(allItems.map((it) => [it.key, it]));

    (THEME_PRESETS[mode] || []).forEach((preset) => {
      const isSelected = activePreset?.id === preset.id;
      const cardBtn = document.createElement('button');
      cardBtn.type = 'button';
      cardBtn.className = `ctp-theme-scheme-card${isSelected ? ' ctp-theme-scheme-card--selected' : ''}`;
      cardBtn.setAttribute('aria-pressed', String(isSelected));

      const bar = document.createElement('div');
      bar.className = 'ctp-theme-scheme-card__bar';
      ['base', 'mantle', 'accent', 'navActive'].forEach((k) => {
        const strip = document.createElement('span');
        strip.className = 'ctp-theme-scheme-card__chip';
        strip.style.backgroundColor = getPresetComponentHex(preset, mode, byKey.get(k));
        bar.appendChild(strip);
      });

      const meta = document.createElement('div');
      meta.className = 'ctp-theme-scheme-card__meta';

      const pName = document.createElement('span');
      pName.className = 'ctp-theme-scheme-card__name';
      pName.textContent = preset.name;

      const pTag = document.createElement('span');
      pTag.className = 'ctp-theme-scheme-card__tag';
      pTag.textContent = preset.tag;

      meta.append(pName, pTag);
      cardBtn.append(bar, meta);
      cardBtn.addEventListener('click', () => {
        applyThemePreset(mode, preset);
        renderThemePageContents(pageEl);
      });
      presetsGrid.appendChild(cardBtn);
    });

    presetsSection.appendChild(presetsGrid);
    inner.appendChild(presetsSection);

    // 2. Component Color Groups
    const paletteSwatches = CTP_PALETTES[mode];

    THEME_COMPONENT_GROUPS.forEach((group) => {
      const section = document.createElement('section');
      section.className = 'ctp-theme-group';

      const groupTitle = document.createElement('h2');
      groupTitle.className = 'ctp-theme-group__title';
      groupTitle.textContent = group.title;
      section.appendChild(groupTitle);

      const list = document.createElement('div');
      list.className = 'ctp-theme-card ctp-theme-list';

      group.items.forEach((item) => {
        const currentHex = getEffectiveComponentHex(cfg, mode, item);
        const isOverridden = Boolean(modeOverrides[item.key]);
        const isExpanded = themeExpandedKey === item.key;

        const entry = document.createElement('div');
        entry.className = `ctp-theme-item${isExpanded ? ' ctp-theme-item--expanded' : ''}`;

        const rowBtn = document.createElement('button');
        rowBtn.type = 'button';
        rowBtn.className = 'ctp-theme-item__row';
        rowBtn.setAttribute('aria-expanded', String(isExpanded));

        const swatch = document.createElement('span');
        swatch.className = 'ctp-theme-item__swatch';
        swatch.style.backgroundColor = currentHex;

        const info = document.createElement('span');
        info.className = 'ctp-theme-item__info';
        const nameEl = document.createElement('span');
        nameEl.className = 'ctp-theme-item__name';
        nameEl.textContent = item.label;
        const descEl = document.createElement('span');
        descEl.className = 'ctp-theme-item__desc';
        descEl.textContent = item.desc;
        info.append(nameEl, descEl);

        const right = document.createElement('span');
        right.className = 'ctp-theme-item__right';

        const hexTag = document.createElement('span');
        hexTag.className = 'ctp-theme-item__hex';
        updateColorBadge(hexTag, currentHex);

        const chev = document.createElement('span');
        chev.className = 'ctp-theme-item__chevron';
        chev.appendChild(createChevronRightSvg());

        right.append(hexTag, chev);
        rowBtn.append(swatch, info, right);
        rowBtn.addEventListener('click', () => {
          themeExpandedKey = isExpanded ? null : item.key;
          renderThemePageContents(pageEl);
        });

        entry.appendChild(rowBtn);

        if (isExpanded) {
          const drawer = document.createElement('div');
          drawer.className = 'ctp-theme-drawer';

          const applyColor = (newHex, refreshFull = true) => {
            const norm = normalizeHex(newHex);
            if (!norm) return;
            const nextCfg = loadThemeConfig();
            if (norm === item.defaults[mode]) {
              delete nextCfg[mode][item.key];
            } else {
              nextCfg[mode][item.key] = norm;
            }
            saveThemeConfig(nextCfg);
            applyCustomThemeOverrides();
            const navRow = document.querySelector('.ctp-theme-nav-row');
            if (navRow) updateThemeNavRowSummary(navRow);

            if (refreshFull) {
              renderThemePageContents(pageEl);
            } else {
              swatch.style.backgroundColor = norm;
              updateColorBadge(hexTag, norm);
              const nowCustom = norm !== item.defaults[mode];
              resetModeBtn.hidden = Object.keys(nextCfg[mode] || {}).length === 0;
              itemResetBtn.hidden = !nowCustom;
              drawer.querySelectorAll('.ctp-theme-preset-swatch').forEach((btn) => {
                const active = btn.dataset.hex === norm;
                btn.classList.toggle('ctp-theme-preset-swatch--selected', active);
                btn.setAttribute('aria-pressed', String(active));
              });
            }
          };

          // Catppuccin presets section
          const presetHead = document.createElement('div');
          presetHead.className = 'ctp-theme-drawer__label';
          presetHead.textContent = `Catppuccin ${mode === 'dark' ? 'Mocha' : 'Latte'} Presets`;

          const presetGrid = document.createElement('div');
          presetGrid.className = 'ctp-theme-preset-grid';

          paletteSwatches.forEach((p) => {
            const pBtn = document.createElement('button');
            pBtn.type = 'button';
            pBtn.className = `ctp-theme-preset-swatch${p.hex === currentHex ? ' ctp-theme-preset-swatch--selected' : ''}`;
            pBtn.dataset.hex = p.hex;
            pBtn.title = `${p.name} (${p.hex.toUpperCase()})`;
            pBtn.setAttribute('aria-label', `${p.name} ${p.hex}`);
            pBtn.setAttribute('aria-pressed', String(p.hex === currentHex));
            pBtn.style.setProperty('--ctp-preset-hex', p.hex);
            pBtn.addEventListener('click', () => applyColor(p.hex, true));
            presetGrid.appendChild(pBtn);
          });

          // Custom picker + hex entry row
          const customRow = document.createElement('div');
          customRow.className = 'ctp-theme-custom-row';

          const customLabel = document.createElement('span');
          customLabel.className = 'ctp-theme-custom-row__label';
          customLabel.textContent = 'Custom Hex';

          const colorInput = document.createElement('input');
          colorInput.type = 'color';
          colorInput.className = 'ctp-theme-color-input';
          colorInput.value = currentHex;
          colorInput.setAttribute('aria-label', `${item.label} color picker`);

          const hexInput = document.createElement('input');
          hexInput.type = 'text';
          hexInput.className = 'ctp-theme-hex-input';
          hexInput.value = currentHex.toUpperCase();
          hexInput.maxLength = 7;
          hexInput.spellcheck = false;
          hexInput.setAttribute('aria-label', `${item.label} hex code`);

          const itemResetBtn = document.createElement('button');
          itemResetBtn.type = 'button';
          itemResetBtn.className = 'ctp-bg-action-btn ctp-theme-item-reset';
          itemResetBtn.textContent = 'Reset';
          itemResetBtn.hidden = !isOverridden;

          colorInput.addEventListener('input', () => {
            hexInput.classList.remove('ctp-theme-hex-input--invalid');
            hexInput.value = colorInput.value.toUpperCase();
            applyColor(colorInput.value, false);
          });

          hexInput.addEventListener('input', () => {
            const norm = normalizeHex(hexInput.value);
            if (norm) {
              hexInput.classList.remove('ctp-theme-hex-input--invalid');
              colorInput.value = norm;
              applyColor(norm, false);
            } else {
              hexInput.classList.add('ctp-theme-hex-input--invalid');
            }
          });

          hexInput.addEventListener('blur', () => {
            const norm = normalizeHex(hexInput.value);
            if (norm) {
              hexInput.value = norm.toUpperCase();
              hexInput.classList.remove('ctp-theme-hex-input--invalid');
            } else {
              const latest = getEffectiveComponentHex(loadThemeConfig(), mode, item);
              hexInput.value = latest.toUpperCase();
              hexInput.classList.remove('ctp-theme-hex-input--invalid');
            }
          });

          itemResetBtn.addEventListener('click', () => {
            applyColor(item.defaults[mode], true);
          });

          customRow.append(customLabel, colorInput, hexInput, itemResetBtn);
          drawer.append(presetHead, presetGrid, customRow);
          entry.appendChild(drawer);
        }

        list.appendChild(entry);
      });

      section.appendChild(list);
      inner.appendChild(section);
    });

    scroll.appendChild(inner);
    pageEl.replaceChildren(header, scroll);
  }

  function openThemePage() {
    const root = getSettingsRoot();
    if (!root) return;
    themeEditorMode = getActiveDisplayMode();

    let pageEl = root.querySelector(':scope > .ctp-theme-page');
    if (!pageEl) {
      pageEl = document.createElement('div');
      pageEl.className = 'ctp-theme-page';
      root.appendChild(pageEl);
    }

    renderThemePageContents(pageEl);
    root.classList.add('ctp-theme-page-open');
    if (!prefersReducedMotion()) {
      pageEl.classList.remove('ctp-settings-in-forward');
      void pageEl.offsetWidth;
      pageEl.classList.add('ctp-settings-in-forward');
    }
  }

  function syncGlobalChatColorMenuLabel() {
    const labelText = 'Global Chat Color/Background';
    const prefs = document.querySelector('.Preferences');
    if (!prefs) return;

    prefs.querySelectorAll('.axo-item-root:not(.ctp-theme-nav-row)').forEach((item) => {
      if (!item.querySelector('.ConversationDetails__chat-color')) return;
      const labelEl = item.querySelector('.axo-item-label-inner') || item.querySelector('.axo-item-label');
      if (labelEl && labelEl.textContent !== labelText) {
        labelEl.textContent = labelText;
      }
    });

    if (prefs.querySelector('.ChatColorPicker__bubbles')) {
      const headerEl =
        prefs.querySelector(':scope > :not(.NavSidebar) > .Preferences__title .Preferences__title--header') ||
        prefs.querySelector(':scope > :not(.NavSidebar) > header h1');
      if (headerEl && headerEl.textContent !== labelText) {
        headerEl.textContent = labelText;
      }
    }
  }

  function syncThemeSettingsEntry() {
    const root = getSettingsRoot();
    if (!root) return;

    const nativeFound = findNativeThemeRow();
    if (!nativeFound) {
      // If user navigated away from Appearance (e.g., via sidebar), close theme page cleanly
      if (root.classList.contains('ctp-theme-page-open')) {
        closeThemePage(false);
      }
      return;
    }

    const { rowEl } = nativeFound;
    rowEl.classList.add('ctp-replaced-theme-row');

    let navRow = rowEl.parentElement?.querySelector(':scope > .ctp-theme-nav-row');
    if (!navRow && rowEl.parentElement) {
      navRow = document.createElement('button');
      navRow.type = 'button';
      navRow.className = 'axo-item-root group ctp-theme-nav-row';

      const inner = document.createElement('div');
      inner.className = 'axo-item-root-inner axo-item-root-secondary ctp-theme-nav-row__inner';

      const leading = document.createElement('div');
      leading.className = 'axo-item-leading';
      const iconWrap = document.createElement('span');
      iconWrap.className = 'axo-item-icon';
      iconWrap.appendChild(createContrastSvg());
      leading.appendChild(iconWrap);

      const content = document.createElement('div');
      content.className = 'axo-item-content';

      const label = document.createElement('div');
      label.className = 'axo-item-label';
      const labelInner = document.createElement('span');
      labelInner.className = 'axo-item-label-inner';
      labelInner.textContent = 'Theme';
      label.appendChild(labelInner);

      const valueWrap = document.createElement('div');
      valueWrap.className = 'axo-item-value ctp-theme-nav-row__value';

      const accessory = document.createElement('div');
      accessory.className = 'axo-item-accessory ctp-theme-nav-row__dots';
      for (let i = 0; i < 3; i += 1) {
        const dot = document.createElement('span');
        dot.className = 'ctp-theme-nav-row__dot';
        accessory.appendChild(dot);
      }

      const trailing = document.createElement('div');
      trailing.className = 'axo-item-trailing';
      const arrow = document.createElement('span');
      arrow.className = 'axo-item-arrow ctp-theme-nav-row__arrow';
      arrow.appendChild(createChevronRightSvg());
      trailing.appendChild(arrow);

      content.append(label, valueWrap, accessory, trailing);
      inner.append(leading, content);
      navRow.appendChild(inner);
      navRow.addEventListener('click', (event) => {
        event.stopPropagation();
        openThemePage();
      });

      rowEl.insertAdjacentElement('afterend', navRow);
    }

    if (navRow) {
      updateThemeNavRowSummary(navRow);
    }
  }

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const root = getSettingsRoot();
      if (root?.classList.contains('ctp-theme-page-open')) {
        event.stopPropagation();
        closeThemePage(true);
      }
    }
  });

  function handleRemovedNodes(mutations) {
    if (prefersReducedMotion() || !document.body) return;

    for (const mutation of mutations) {
      for (const node of mutation.removedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.classList.contains('ctp-exit-ghost') || node.classList.contains('ctp-settings-exit-ghost') || node.closest?.('.ctp-exit-ghost, .ctp-settings-exit-ghost')) {
          continue;
        }

        // 0. Reply compose quote bar exit slide-out
        if (
          mutation.target?.classList?.contains('CompositionArea__row--column') &&
          mutation.target.isConnected &&
          node.classList.contains('quote-wrapper')
        ) {
          const cachedH = quoteHeights?.get(node) || Math.ceil(node.getBoundingClientRect().height) || 56;
          const clone = node.cloneNode(true);
          stripIdsAndMuteMedia(clone);
          clone.removeAttribute('data-ctp-quote-entering');
          clone.classList.add('ctp-exit-ghost', 'ctp-quote-exit-ghost');
          clone.setAttribute('aria-hidden', 'true');
          clone.setAttribute('inert', '');
          clone.style.pointerEvents = 'none';
          clone.style.setProperty('--ctp-quote-height', `${cachedH}px`);
          mutation.target.prepend(clone);
          setTimeout(() => {
            clone.remove();
          }, 165);
          continue;
        }

        // 0b. Settings page switch (capture departing .Preferences__page or main while .Preferences remains open)
        if (
          lastSettingsState &&
          mutation.target?.classList?.contains('Preferences') &&
          !node.classList.contains('NavSidebar') &&
          document.querySelector('.Preferences')?.isConnected
        ) {
          const pageContainer =
            node.querySelector(':scope > .Preferences__page') ||
            node.querySelector(':scope > main');
          if (pageContainer) {
            const scrollEl = getSettingsScrollEl(pageContainer);
            const savedScrollTop = scrollEl ? scrollEl.scrollTop || 0 : 0;
            const clone = pageContainer.cloneNode(true);
            stripIdsAndMuteMedia(clone);
            clone.classList.remove(...SETTINGS_IN_CLASSES);
            clone.querySelectorAll('.Preferences__settings-pane').forEach((p) => {
              p.classList.remove(...SETTINGS_IN_CLASSES);
            });
            pendingSettingsExit = { clone, scrollTop: savedScrollTop, ts: Date.now() };
            continue;
          }
        }

        // 1. Image / media Lightbox close animation
        const lightbox = node.matches('.Lightbox__container')
          ? node
          : node.querySelector('.Lightbox__container');
        if (lightbox) {
          const clone = lightbox.cloneNode(true);
          stripIdsAndMuteMedia(clone);
          clone.classList.add('ctp-lightbox-exit');
          mountExitGhost(clone, document.body, 220);
          continue;
        }

        // 2. Radix Dropdown / Context / Select menus ("...", message menus, right-click menus)
        const wrappers = findRemovedMatches(node, '[data-radix-popper-content-wrapper]');
        let handledMenu = false;
        for (const wrapper of wrappers) {
          if (!wrapper.querySelector('.axo-menu-content, .axo-select-content')) continue;
          if (
            wrapper.style.visibility === 'hidden' ||
            !wrapper.style.transform ||
            wrapper.style.transform.includes('-200%')
          ) {
            continue;
          }
          const clone = wrapper.cloneNode(true);
          stripIdsAndMuteMedia(clone);
          clone.style.zIndex = '99999';
          clone.querySelectorAll('.axo-menu-content, .axo-select-content').forEach((menu) => {
            menu.classList.add('ctp-menu-exit');
            menu.setAttribute('data-state', 'closed');
          });
          mountExitGhost(clone, document.body, 180);
          handledMenu = true;
        }
        if (handledMenu) continue;

        // 3. Emoji / Sticker Popover
        const funOverlays = findRemovedMatches(node, '[data-fun-overlay]');
        let handledOverlay = false;
        for (const overlay of funOverlays) {
          if (!overlay.querySelector('.FunPopover__Dialog')) continue;
          if (!overlay.style.transform && !overlay.style.top && !overlay.style.left) continue;
          const clone = overlay.cloneNode(true);
          stripIdsAndMuteMedia(clone);
          clone.style.zIndex = '99999';
          clone.querySelectorAll('.FunPopover__Dialog').forEach((dialog) => {
            dialog.classList.add('ctp-picker-exit');
          });
          mountExitGhost(clone, document.body, 180);
          handledOverlay = true;
        }
        if (handledOverlay) continue;

        // 4. Quick Reaction Picker pill (not embedded inside Story modal)
        const pickers = findRemovedMatches(node, '.module-ReactionPickerPicker');
        for (const picker of pickers) {
          if (picker.closest('.StoryViewsNRepliesModal')) continue;
          const positioned = picker.style.transform
            ? picker
            : node.style?.transform
              ? node
              : null;
          if (!positioned) continue;
          const clone = positioned.cloneNode(true);
          stripIdsAndMuteMedia(clone);
          clone.style.zIndex = '99999';
          if (clone.classList.contains('module-ReactionPickerPicker')) {
            clone.classList.add('ctp-picker-exit');
          } else {
            clone.querySelectorAll('.module-ReactionPickerPicker').forEach((el) => {
              el.classList.add('ctp-picker-exit');
            });
          }
          mountExitGhost(clone, mutation.target, 180);
        }
      }
    }
  }

  let reduxSubscribed = false;

  function ensureReduxSubscription() {
    if (reduxSubscribed) return;
    if (typeof window.reduxStore?.subscribe === 'function') {
      reduxSubscribed = true;
      window.reduxStore.subscribe(() => {
        scheduleScan();
      });
    }
  }

  function scan() {
    try {
      ensureReduxSubscription();
      applyCustomThemeOverrides();
      syncActiveChatColor();
      syncActiveBackground();
      syncBgParallaxScrollers();
      syncComposerClearance();
      syncQuoteObservers();
      syncTypingAutoScroll();
      syncReactionAvatars();
      document.querySelectorAll('.Inbox__no-conversation-open').forEach((el) => {
        injectWelcomeCard(el);
      });
      document.querySelectorAll('.ChatColorPicker__bubbles').forEach((el) => {
        injectCatppuccinPresets(el);
        injectBackgroundPicker(el);
      });
      document.querySelectorAll('.Preferences__scroll-area').forEach((el) => {
        injectSettingsNote(el);
      });
      syncThemeSettingsEntry();
      syncGlobalChatColorMenuLabel();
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

  const observer = new MutationObserver((mutations) => {
    try {
      handleRemovedNodes(mutations);
      handleAddedNodes(mutations);
    } catch (_err) {
      // Never block DOM mutations on animation clones.
    }
    scheduleScan();
  });

  function startObserver() {
    if (!document.body) return;
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    scan();
  }

  if (document.body) {
    startObserver();
  } else {
    window.addEventListener('DOMContentLoaded', startObserver);
  }
})();
