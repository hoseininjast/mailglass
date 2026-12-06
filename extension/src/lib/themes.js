// @ts-check
/**
 * Theme definitions. Every theme is free.
 *
 * The look is "glass": translucent panels over a soft, static color wash.
 * Because translucent colors change with whatever is behind them, contrast
 * cannot be checked on a single background color. `surfacePoints()` computes
 * the actual composited colors text can sit on (base, under each glow, under
 * both glows; then glass, hover and selected layers on top of each), and the
 * unit tests check WCAG contrast against every one of them for every
 * theme × accent combination.
 *
 * Performance: the wash is two static radial gradients (no animation, no
 * filters). Real `backdrop-filter` blur is used only on the small sticky
 * header/footer and is dropped entirely when effects are off or the OS asks
 * for reduced transparency.
 */

/**
 * @typedef {Object} Theme
 * @property {'light' | 'dark'} scheme
 * @property {string} bg          Base page color (hex)
 * @property {string} text        Primary text
 * @property {string} muted       Secondary text (snippets, timestamps)
 * @property {string} border      Form-control outlines (≥3:1)
 * @property {string} danger      Error text
 * @property {string} glass       Panel tint (hex), drawn at `glassAlpha`
 * @property {number} glassAlpha
 * @property {number} glassStrongAlpha  Header/footer bars
 * @property {string} glow2       Second wash color; the first is the deep accent shade
 * @property {number} glowAlpha   Peak opacity of each wash blob
 */

/** @type {Record<string, Theme>} */
export const THEMES = {
  light: {
    scheme: 'light', bg: '#eceff5', text: '#111318', muted: '#484e5a', border: '#737a88', danger: '#a8221b',
    glass: '#ffffff', glassAlpha: 0.62, glassStrongAlpha: 0.72, glow2: '#d18cff', glowAlpha: 0.32,
  },
  paper: {
    scheme: 'light', bg: '#f1e9da', text: '#241e14', muted: '#52463a', border: '#857861', danger: '#951f15',
    glass: '#fffaf0', glassAlpha: 0.6, glassStrongAlpha: 0.72, glow2: '#f0b36a', glowAlpha: 0.34,
  },
  dark: {
    scheme: 'dark', bg: '#0f1115', text: '#f3f5f8', muted: '#b9bfc9', border: '#878d99', danger: '#f7b4ad',
    glass: '#ffffff', glassAlpha: 0.07, glassStrongAlpha: 0.1, glow2: '#4a2aa8', glowAlpha: 0.3,
  },
  amoled: {
    scheme: 'dark', bg: '#000000', text: '#f4f4f4', muted: '#b0b0b0', border: '#7d7d7d', danger: '#ff8f85',
    glass: '#ffffff', glassAlpha: 0.06, glassStrongAlpha: 0.08, glow2: '#3b3bb8', glowAlpha: 0.16,
  },
  forest: {
    scheme: 'dark', bg: '#0a1610', text: '#f0f7f2', muted: '#bed3c7', border: '#88a594', danger: '#f8b4ad',
    glass: '#ffffff', glassAlpha: 0.06, glassStrongAlpha: 0.09, glow2: '#1d6b43', glowAlpha: 0.22,
  },
  contrast: {
    scheme: 'dark', bg: '#000000', text: '#ffffff', muted: '#e6e6e6', border: '#ffffff', danger: '#ffb3ad',
    glass: '#000000', glassAlpha: 1, glassStrongAlpha: 1, glow2: '#000000', glowAlpha: 0,
  },
};

/** "system" follows prefers-color-scheme between light and dark. */
export const THEME_IDS = ['system', ...Object.keys(THEMES)];

/**
 * Accent colors, one shade for light themes and one for dark themes.
 * @type {Record<string, { light: string, dark: string }>}
 */
export const ACCENTS = {
  blue: { light: '#1650b5', dark: '#8ab4f8' },
  teal: { light: '#006157', dark: '#5fd4c4' },
  green: { light: '#21632a', dark: '#81c995' },
  orange: { light: '#8f3c00', dark: '#fbad70' },
  rose: { light: '#a8144f', dark: '#f48fb1' },
  violet: { light: '#5f36b8', dark: '#c3a6ff' },
};
export const ACCENT_IDS = Object.keys(ACCENTS);

/**
 * Per-account colors, used as an avatar tint + ring. Color is never the only
 * cue: the account name is shown in the switcher and on every row of the
 * "All" list, so the ring itself is decorative (no 3:1 requirement); the
 * avatar initial on the tint is tested for 4.5:1.
 */
export const ACCOUNT_COLORS = ['#3b7ded', '#e04a3f', '#20903f', '#c26401', '#a259f0', '#008c9c', '#93812d'];

/** Alpha of the hover wash (text color) and of selected / avatar tints. */
export const HOVER_ALPHA = 0.07;
export const SELECTED_ALPHA = 0.16;
export const AVATAR_ALPHA = 0.22;
/** Inset rows inside a glass card: lighten on light themes, darken on dark ones. */
export const INSET = { light: { color: '#ffffff', alpha: 0.55 }, dark: { color: '#000000', alpha: 0.22 } };
/** Sticky header/footer opacity. Content scrolls (blurred) underneath. */
export const BAR_ALPHA = 0.86;

// ---- color helpers ----

/** @param {string} hex @returns {[number, number, number]} */
function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** @param {[number, number, number]} c */
function hexOf(c) {
  return `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Source-over composite of `top` at `alpha` onto opaque `under` (sRGB,
 * which is how browsers blend).
 * @param {string} top @param {number} alpha @param {string} under
 */
export function mix(top, alpha, under) {
  const a = rgb(top);
  const b = rgb(under);
  return hexOf([0, 1, 2].map((i) => b[i] + (a[i] - b[i]) * alpha));
}

/** @param {string} hex @param {number} alpha */
export function rgba(hex, alpha) {
  const [r, g, b] = rgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** @param {string} hex @returns {number} */
export function relativeLuminance(hex) {
  const ch = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** @param {string} a @param {string} b @returns {number} */
export function contrastRatio(a, b) {
  const [l1, l2] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Black or white, whichever reads better on `bg`. @param {string} bg */
export function onColor(bg) {
  return contrastRatio(bg, '#000000') >= contrastRatio(bg, '#ffffff') ? '#000000' : '#ffffff';
}

/**
 * Resolve a theme id ("system" included) to concrete colors.
 * @param {string} themeId
 * @param {string} accentId
 * @param {boolean} prefersDark
 */
export function resolveTheme(themeId, accentId, prefersDark) {
  const id = themeId === 'system' || !THEMES[themeId] ? (prefersDark ? 'dark' : 'light') : themeId;
  const theme = THEMES[id];
  const accentSet = ACCENTS[accentId] ?? ACCENTS.blue;
  // High-contrast theme uses a fixed bright accent for maximum legibility.
  const accent = id === 'contrast' ? '#ffd60a' : accentSet[theme.scheme];
  // The wash always uses the deep accent shade: a bright shade would lift a
  // dark background enough to hurt text contrast.
  const glow1 = accentSet.light;
  return { id, ...theme, accent, glow1, onAccent: onColor(accent) };
}

/**
 * Every opaque color that text can end up on, after compositing.
 * Gradients interpolate linearly between these end points, and luminance
 * is monotonic along such a line, so checking the end points bounds the
 * whole gradient.
 * @param {ReturnType<typeof resolveTheme>} t
 */
export function surfacePoints(t) {
  const g1 = mix(t.glow1, t.glowAlpha, t.bg);
  const g2 = mix(t.glow2, t.glowAlpha, t.bg);
  const both = mix(t.glow2, t.glowAlpha, g1);
  const base = [t.bg, g1, g2, both];
  const glass = base.flatMap((p) => [mix(t.glass, t.glassAlpha, p), mix(t.glass, t.glassStrongAlpha, p)]);
  const hover = glass.map((p) => mix(t.text, HOVER_ALPHA, p));
  const selected = glass.map((p) => mix(t.accent, SELECTED_ALPHA, p));
  // Inset rows inside a glass card (account rows, theme tiles, inputs).
  const inset = INSET[t.scheme];
  const nested = glass.map((p) => mix(inset.color, inset.alpha, p));
  const nestedHover = nested.map((p) => mix(t.text, HOVER_ALPHA, p));
  // Bars: worst case is list text scrolling underneath. After the blur a
  // text pixel is at most ~50% text color, so test that as the backdrop.
  const barTint = barTintOf(t);
  const bar = glass.flatMap((p) => [mix(barTint, BAR_ALPHA, p), mix(barTint, BAR_ALPHA, mix(t.text, 0.5, p))]);
  return { base, glass, hover, selected, bar, nested, nestedHover };
}

/** Light themes tint bars with the glass color, dark themes with the page color. @param {ReturnType<typeof resolveTheme>} t */
function barTintOf(t) {
  return t.scheme === 'light' ? t.glass : t.bg;
}

/**
 * Apply a theme to a document root as CSS custom properties.
 * @param {HTMLElement} root
 * @param {string} themeId
 * @param {string} accentId
 * @param {boolean} prefersDark
 * @param {boolean} [effects] Glass effects (blur, wash); false = solid and cheapest
 */
export function applyTheme(root, themeId, accentId, prefersDark, effects = true) {
  const t = resolveTheme(themeId, accentId, prefersDark);
  const vars = {
    '--bg': t.bg,
    '--text': t.text,
    '--muted': t.muted,
    '--border': t.border,
    '--danger': t.danger,
    '--accent': t.accent,
    '--on-accent': t.onAccent,
    '--glow-1': rgba(t.glow1, t.glowAlpha),
    '--glow-2': rgba(t.glow2, t.glowAlpha),
    '--glass': rgba(t.glass, t.glassAlpha),
    '--glass-strong': rgba(t.glass, t.glassStrongAlpha),
    // Opaque equivalents used when effects are off: same colors, no blending work.
    '--glass-solid': mix(t.glass, t.glassAlpha, t.bg),
    '--glass-strong-solid': mix(t.glass, t.glassStrongAlpha, t.bg),
    '--inset': rgba(INSET[t.scheme].color, INSET[t.scheme].alpha),
    '--bar': rgba(barTintOf(t), BAR_ALPHA),
    '--bar-solid': mix(barTintOf(t), BAR_ALPHA, t.bg),
    '--hover': rgba(t.text, HOVER_ALPHA),
    '--selected': rgba(t.accent, SELECTED_ALPHA),
    '--hairline': t.scheme === 'light' ? rgba('#000000', 0.08) : rgba('#ffffff', 0.1),
    '--highlight': t.scheme === 'light' ? rgba('#ffffff', 0.85) : rgba('#ffffff', 0.12),
    '--shadow': t.scheme === 'light' ? rgba('#1a2340', 0.1) : rgba('#000000', 0.45),
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.style.colorScheme = t.scheme;
  root.dataset.theme = t.id;
  root.dataset.scheme = t.scheme;
  root.dataset.effects = effects && t.id !== 'contrast' ? 'on' : 'off';
}
