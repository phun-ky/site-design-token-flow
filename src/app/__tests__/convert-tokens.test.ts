import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { DTCGDocument } from '../../tokens';
import { convertTokenText, YOUR_TOKENS_SET } from '../convert-tokens';

/** A token document read without its types, to reach into it */
type Loose = { [key: string]: Loose };

const STUDIO = JSON.stringify({
  core: { red: { value: '#c14242', type: 'color' } },
  light: { accent: { value: '{red}', type: 'color' } },
  dark: { accent: { value: '#000000', type: 'color' } },
  $themes: [
    {
      id: 'l',
      name: 'Light',
      group: 'mode',
      selectedTokenSets: { core: 'source', light: 'enabled' }
    },
    {
      id: 'd',
      name: 'Dark',
      selectedTokenSets: { core: 'source', dark: 'enabled' }
    }
  ],
  $metadata: { tokenSetOrder: ['core', 'light', 'dark'] }
});

describe('convertTokenText', () => {
  it('returns a DTCG file as it is', () => {
    const text = JSON.stringify({
      a: { $type: 'number', $value: 1 }
    });
    const result = convertTokenText(text);

    assert.equal(result?.summary.format, 'dtcg');
    assert.equal(result?.conversion.converted, 1);
    assert.deepEqual(result?.conversion.notes, []);
  });

  it('converts a Tokens Studio file with its first theme, another, or chosen sets', () => {
    const first = convertTokenText(STUDIO);

    assert.equal(first?.summary.format, 'tokens-studio');
    assert.deepEqual(first?.summary.themes, [
      { id: 'l', name: 'Light', group: 'mode' },
      { id: 'd', name: 'Dark' }
    ]);
    assert.deepEqual(first?.uses, {
      core: 'included',
      light: 'included',
      dark: 'left-out'
    });
    assert.equal(first?.checked.problems.length, 0);

    const dark = convertTokenText(STUDIO, { theme: 'd' });

    assert.deepEqual(dark?.uses, {
      core: 'included',
      light: 'left-out',
      dark: 'included'
    });

    const chosen = convertTokenText(STUDIO, {
      theme: '',
      uses: { core: 'left-out', light: 'included', dark: 'left-out' }
    });

    // The accent's reference is in a set left out
    assert.equal(chosen?.conversion.converted, 0);
    assert.equal(chosen?.conversion.notes[0].kind, 'left-out');
  });

  it('reads a file as the format chosen, over the guess (#128)', () => {
    // Tokens Studio in the $value style, with only DTCG types: guessed DTCG
    const text = JSON.stringify({
      space: { s: { $type: 'number', $value: 4 } }
    });

    assert.equal(convertTokenText(text)?.summary.format, 'dtcg');

    const studio = convertTokenText(text, { format: 'tokens-studio' });

    assert.equal(studio?.summary.format, 'tokens-studio');
    assert.equal(studio?.conversion.converted, 1);
    assert.equal(
      convertTokenText(STUDIO, { format: 'dtcg' })?.summary.format,
      'dtcg'
    );
    // Only an object can be read as Tokens Studio
    assert.equal(
      convertTokenText('[]', { format: 'tokens-studio' })?.summary.format,
      'dtcg'
    );
  });

  it("counts a DTCG file's tokens that refer to tokens it doesn't have (#127)", () => {
    const converted = convertTokenText(
      JSON.stringify({ cta: { $type: 'color', $value: '{color.blue}' } })
    );

    assert.equal(converted?.conversion.converted, 1);
    assert.equal(converted?.summary.sets[0].count, 1);
    // On its own, the reference doesn't resolve
    assert.equal(converted?.checked.tokens.length, 0);
  });

  it('resolves references to your tokens when adding, and keeps them references (#129)', () => {
    const yours = {
      color: {
        $type: 'color',
        red: { $value: { colorSpace: 'srgb', components: [1, 0, 0] } }
      }
    } as unknown as DTCGDocument;
    const text = JSON.stringify({
      semantic: {
        text: { value: '{color.red}', type: 'color' },
        soft: { value: 'rgba({color.red}, 0.5)', type: 'color' }
      }
    });
    const alone = convertTokenText(text);
    const added = convertTokenText(text, { yours });
    const document = added?.conversion.document as Loose;
    const details =
      document.$extensions['net.phun-ky.design-token-flow'].tokensStudio;

    // On its own, both are left out
    assert.equal(alone?.conversion.converted, 0);
    assert.equal(added?.conversion.converted, 2);
    assert.equal(added?.summary.yours, 1);
    assert.equal(document.semantic.text.$value, '{color.red}');
    assert.equal(document.semantic.soft.$value.alpha, 0.5);
    // Your tokens are not part of the file's export
    assert.equal(YOUR_TOKENS_SET in details.remainder, false);
    assert.equal(
      (details.order as unknown as string[]).includes(YOUR_TOKENS_SET),
      false
    );
    // Tokens that can't be read are passed over
    assert.equal(
      convertTokenText(text, { yours: [] as unknown as DTCGDocument })
        ?.conversion.converted,
      0
    );
  });

  it('returns null for text that is not JSON', () => {
    assert.equal(convertTokenText('{ "a": '), null);
  });
});
