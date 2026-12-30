import type { ProductTag } from '@/types/database';

// Peças religiosas que receberam a tag Natal, mas são vendidas o ano todo.
const YEAR_ROUND_SLUGS = new Set([
  'nossa-senhora-aparecida-mini',
  'divino-espirito-santo',
  'miniatura-jesus-cristo',
  'sagrada-familia-minimalista',
]);

const CHRISTMAS_SLIDE_IDS = new Set(['monte-seu-kit', 'monte-seu-kit-natalino', 'monte-seu-kit-religioso']);

export const isChristmasTag = (tag: Pick<ProductTag, 'name'>) => tag.name.trim().toLocaleLowerCase('pt-BR') === 'natal';

/** Tira das vitrines o que tem a tag Natal. Nada é apagado: produtos e pedidos continuam no banco. */
export function withoutChristmasProducts<T extends { slug?: string | null; tags?: Array<Pick<ProductTag, 'name'>> }>(products: T[]): T[] {
  return products.flatMap((product) => {
    if (!product.tags?.some(isChristmasTag)) return [product];
    if (!YEAR_ROUND_SLUGS.has(product.slug ?? '')) return [];
    return [{ ...product, tags: product.tags.filter((tag) => !isChristmasTag(tag)) }];
  });
}

export function isChristmasSlide(slide: { id: string }) {
  return CHRISTMAS_SLIDE_IDS.has(slide.id);
}
