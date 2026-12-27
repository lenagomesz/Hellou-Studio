import { describe, expect, it } from 'vitest';
import { isChristmasSlide, withoutChristmasProducts } from '@/lib/seasonal-catalog';

const tag = (name: string) => ({ id: name, name, color: '#EC4899' });

describe('catálogo fora do Natal', () => {
  it('tira das vitrines os produtos com a tag Natal e mantém os demais', () => {
    const products = [
      { slug: 'papai-noel-tricotado', tags: [tag(' NATAL ')] },
      { slug: 'chaveiro', tags: [tag('Novidade')] },
      { slug: 'sem-tags' },
    ];
    expect(withoutChristmasProducts(products).map((product) => product.slug)).toEqual(['chaveiro', 'sem-tags']);
  });

  it('mantém as peças religiosas do ano todo, sem o selo de Natal', () => {
    const [product] = withoutChristmasProducts([
      { slug: 'divino-espirito-santo', tags: [tag('Natal'), tag('Religioso')] },
    ]);
    expect(product.tags?.map((item) => item.name)).toEqual(['Religioso']);
  });

  it('reconhece somente os banners dos kits de Natal', () => {
    expect(isChristmasSlide({ id: 'monte-seu-kit-natalino' })).toBe(true);
    expect(isChristmasSlide({ id: 'personalizaveis' })).toBe(false);
  });
});
