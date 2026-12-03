import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CardMeta from './CardMeta';

const html = (kind: string, seasons?: number) =>
  renderToStaticMarkup(createElement(CardMeta, { facts: 2020, kind, seasons }));

describe('a card’s caption', () => {
  it('says Film for a film', () => {
    expect(html('movie')).toContain('<span class="card-meta-kind">Film</span>');
  });

  it('counts a series’ seasons', () => {
    expect(html('series', 1)).toContain('>1 season<');
    expect(html('series', 5)).toContain('>5 seasons<');
  });

  it('says nothing for a series with no season counted', () => {
    expect(html('series')).not.toContain('card-meta-kind');
  });
});
