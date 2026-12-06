// @ts-check
/**
 * Theme definitions. Every theme is free. Colors live here (single source
 * of truth) so the unit tests can verify WCAG contrast for every
 * theme × accent combination; pages apply them as CSS custom properties.
 */

/**
 * @typedef {Object} Theme
 * @property {'light' | 'dark'} scheme
 * @property {string} bg        Page background
 * @property {string} surface   Cards, list rows
 * @property {string} surface2  Hover / selected rows
 * @property {string} text      Primary text
 * @property {string} muted     Secondary text (snippets, timestamps)
 * @property {string} border    Separators, control outlines
 * @property {string} danger    Error text and badges
 */

/** @type {Record<string, Theme>} */
export const THEMES = {
  light: {
    scheme: 'light', bg: '#ffffff', surface: '#f5f6f8', surface2: '#e8ebf0',
    text: '#1a1c20', muted: '#545a66', border: '#8a919e', danger: '#b3261e',
  },
  paper: {
    scheme: 'light', bg: '#f8f3e8', surface: '#f0e9da', surface2: '#ebe3d2',
    text: '#2b2418', muted: '#5a4e3c', border: '#8c7f68', danger: '#9e2318',
  },
  dark: {
    scheme: 'dark', bg: '#1c1e22', surface: '#25282d', surface2: '#30343a',
    text: '#e8eaed', muted: '#a9afb9', border: '#6d737e', danger: '#f2a39b',
  },
  amoled: {
    scheme: 'dark', bg: '#000000', surface: '#0a0a0a', surface2: '#1c1c1c',
    text: '#f2f2f2', muted: '#a8a8a8', border: '#6b6b6b', danger: '#ff8a80',
  },
  forest: {
    scheme: 'dark', bg: '#12201a', surface: '#182a21', surface2: '#22372c',
    text: '#e4efe8', muted: '#a3bcae', border: '#5f7d6c', danger: '#f4a199',
  },
  contrast: {
    scheme: 'dark', bg: '#000000', surface: '#000000', surface2: '#262626',
    text: '#ffffff', muted: '#e6e6e6', border: '#ffffff', danger: '#ffb3ad',
  },
};

/** "system" follows prefers-color-scheme between light and dark. */
export const THEME_IDS = ['system', ...Object.keys(THEMES)];

/**
 * Accent colors, one shade for light themes and one for dark themes.
 * @type {Record<string, { light: string, dark: string }>}
 */
export const ACCENTS = {
  blue: { light: '#1856c0', dark: '#8ab4f8' },
  teal: { light: '#00695e', dark: '#5fd4c4' },
  green: { light: '#246b2a', dark: '#81c995' },
  orange: { light: '#984000', dark: '#fbad70' },
  rose: { light: '#b8175a', dark: '#f48fb1' },
  violet: { light: '#6a3fc8', dark: '#c3a6ff' },
};
export const ACCENT_IDS = Object.keys(ACCENTS);

/**
 * Per-account dot colors. Mid-luminance so they keep ≥3:1 non-text
 * contrast against both light and dark backgrounds. The account name is
 * always shown next to the dot, so color is never the only cue.
 */
export const ACCOUNT_COLORS = ['#3b7ded', '#e04a3f', '#20903f', '#c26401', '#a259f0', '#008c9c', '#93812d'];

// ---- WCAG helpers ----

/** @param {string} hex @returns {number} */
export function relativeLuminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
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
  // High-contrast theme uses a fixed bright accent ramp for maximum legibility.
  const accent = id === 'contrast' ? '#ffd60a' : accentSet[theme.scheme];
  return { id, ...theme, accent, onAccent: onColor(accent) };
}

/**
 * Apply a theme to a document root as CSS custom properties.
 * @param {HTMLElement} root
 * @param {string} themeId
 * @param {string} accentId
 * @param {boolean} prefersDark
 */
export function applyTheme(root, themeId, accentId, prefersDark) {
  const t = resolveTheme(themeId, accentId, prefersDark);
  const vars = {
    '--bg': t.bg, '--surface': t.surface, '--surface-2': t.surface2, '--text': t.text,
    '--muted': t.muted, '--border': t.border, '--danger': t.danger,
    '--accent': t.accent, '--on-accent': t.onAccent,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.style.colorScheme = t.scheme;
  root.dataset.theme = t.id;
}
