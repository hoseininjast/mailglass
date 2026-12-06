import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, ACCENT_IDS, ACCOUNT_COLORS, contrastRatio, resolveTheme } from '../extension/src/lib/themes.js';

const AA_TEXT = 4.5;
const AA_UI = 3;

test('at least 6 themes, including a true dark and an AMOLED black', () => {
  assert.ok(Object.keys(THEMES).length >= 6);
  assert.equal(THEMES.dark.scheme, 'dark');
  assert.equal(THEMES.amoled.bg, '#000000');
});

for (const themeId of Object.keys(THEMES)) {
  for (const accentId of ACCENT_IDS) {
    test(`contrast: ${themeId} × ${accentId}`, () => {
      const t = resolveTheme(themeId, accentId, false);
      for (const surface of ['bg', 'surface', 'surface2']) {
        const s = t[surface];
        assert.ok(contrastRatio(t.text, s) >= AA_TEXT, `text on ${surface}: ${contrastRatio(t.text, s).toFixed(2)}`);
        assert.ok(contrastRatio(t.muted, s) >= AA_TEXT, `muted on ${surface}: ${contrastRatio(t.muted, s).toFixed(2)}`);
        assert.ok(contrastRatio(t.danger, s) >= AA_TEXT, `danger on ${surface}: ${contrastRatio(t.danger, s).toFixed(2)}`);
        assert.ok(contrastRatio(t.accent, s) >= AA_TEXT, `accent on ${surface}: ${contrastRatio(t.accent, s).toFixed(2)}`);
      }
      assert.ok(contrastRatio(t.onAccent, t.accent) >= AA_TEXT, `on-accent: ${contrastRatio(t.onAccent, t.accent).toFixed(2)}`);
      assert.ok(contrastRatio(t.border, t.bg) >= AA_UI, `border (control outline) on bg: ${contrastRatio(t.border, t.bg).toFixed(2)}`);
    });
  }
  test(`account dot colors are distinguishable on ${themeId}`, () => {
    const t = THEMES[themeId];
    for (const c of ACCOUNT_COLORS) {
      for (const s of [t.bg, t.surface, t.surface2]) {
        assert.ok(contrastRatio(c, s) >= AA_UI, `${c} on ${s}: ${contrastRatio(c, s).toFixed(2)}`);
      }
    }
  });
}

test('system theme follows prefers-color-scheme', () => {
  assert.equal(resolveTheme('system', 'blue', false).id, 'light');
  assert.equal(resolveTheme('system', 'blue', true).id, 'dark');
  assert.equal(resolveTheme('nope', 'nope', true).id, 'dark', 'unknown ids fall back safely');
});
