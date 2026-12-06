import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  THEMES, ACCENT_IDS, ACCOUNT_COLORS, AVATAR_ALPHA, contrastRatio, resolveTheme, surfacePoints, mix,
} from '../extension/src/lib/themes.js';

const AA_TEXT = 4.5;
const AA_UI = 3;

/** @param {string} fg @param {string[]} bgs @param {number} min @param {string} what */
function assertAll(fg, bgs, min, what) {
  for (const bg of bgs) {
    const r = contrastRatio(fg, bg);
    assert.ok(r >= min, `${what}: ${fg} on ${bg} = ${r.toFixed(2)} (< ${min})`);
  }
}

test('at least 6 themes, including a true dark and an AMOLED black', () => {
  assert.ok(Object.keys(THEMES).length >= 6);
  assert.equal(THEMES.dark.scheme, 'dark');
  assert.equal(THEMES.amoled.bg, '#000000');
});

test('mix composites like the browser (source-over, sRGB)', () => {
  assert.equal(mix('#ffffff', 0.5, '#000000'), '#808080');
  assert.equal(mix('#ff0000', 1, '#00ff00'), '#ff0000');
  assert.equal(mix('#ff0000', 0, '#00ff00'), '#00ff00');
});

for (const themeId of Object.keys(THEMES)) {
  for (const accentId of ACCENT_IDS) {
    test(`contrast on every composited surface: ${themeId} × ${accentId}`, () => {
      const t = resolveTheme(themeId, accentId, false);
      const p = surfacePoints(t);
      // Design rule: text never sits directly on the color wash, only on a
      // glass panel (and its hover / selected states). Controls sit on glass.
      const readable = [...p.glass, ...p.hover];
      assertAll(t.text, [...readable, ...p.selected], AA_TEXT, 'text');
      assertAll(t.muted, readable, AA_TEXT, 'muted');
      assertAll(t.danger, p.glass, AA_TEXT, 'danger');
      assertAll(t.accent, p.glass, AA_TEXT, 'accent text');
      assertAll(t.onAccent, [t.accent], AA_TEXT, 'on-accent');
      assertAll(t.border, p.glass, AA_UI, 'control outline');
      // Glass nested in glass, and hover/status chips on it.
      assertAll(t.text, [...p.nested, ...p.nestedHover], AA_TEXT, 'text on nested glass');
      assertAll(t.muted, [...p.nested, ...p.nestedHover], AA_TEXT, 'muted on nested glass');
      assertAll(t.danger, p.nestedHover, AA_TEXT, 'danger chip on nested glass');
      assertAll(t.border, p.nested, AA_UI, 'control outline on nested glass');
      // Sticky header/footer with content scrolling underneath.
      assertAll(t.text, p.bar, AA_TEXT, 'text on bar');
      assertAll(t.muted, p.bar, AA_TEXT, 'muted on bar');
      assertAll(t.accent, p.bar, AA_TEXT, 'accent on bar');
    });
  }

  test(`avatar initials stay readable on every account tint on ${themeId}`, () => {
    const t = resolveTheme(themeId, 'blue', false);
    const p = surfacePoints(t);
    for (const c of ACCOUNT_COLORS) {
      // Avatar initial is drawn in the text color on a tint of the account color.
      assertAll(t.text, p.glass.map((g) => mix(c, AVATAR_ALPHA, g)), AA_TEXT, `avatar initial on ${c}`);
    }
  });
}

test('system theme follows prefers-color-scheme', () => {
  assert.equal(resolveTheme('system', 'blue', false).id, 'light');
  assert.equal(resolveTheme('system', 'blue', true).id, 'dark');
  assert.equal(resolveTheme('nope', 'nope', true).id, 'dark', 'unknown ids fall back safely');
});
