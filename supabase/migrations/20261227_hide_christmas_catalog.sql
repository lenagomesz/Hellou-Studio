-- Fim do Natal: tira os produtos natalinos de venda sem apagar nada.
-- Produtos, pedidos, clientes, fotos e tags continuam no banco. Para voltar a
-- vender uma peça, basta reativá-la em Dashboard > Produtos.
-- As tabelas existentes permanecem protegidas por ENABLE ROW LEVEL SECURITY.

-- Peças religiosas vendidas o ano todo ficam ativas (mesma lista de
-- lib/seasonal-catalog.ts). Arquivos STL não são alterados.
UPDATE public.products AS product
SET active = false, updated_at = now()
WHERE product.active = true
  AND (product.type = 'physical' OR product.type IS NULL)
  AND COALESCE(product.slug, '') NOT IN (
    'nossa-senhora-aparecida-mini',
    'divino-espirito-santo',
    'miniatura-jesus-cristo',
    'sagrada-familia-minimalista'
  )
  AND EXISTS (
    SELECT 1
    FROM public.product_tag_assignments assignment
    JOIN public.product_tags tag ON tag.id = assignment.tag_id
    WHERE assignment.product_id = product.id
      AND lower(trim(tag.name)) = 'natal'
  );

-- Oculta os banners dos kits de Natal; os demais banners não mudam.
UPDATE public.store_settings
SET settings = jsonb_set(
  settings,
  '{home,heroSlides}',
  (
    SELECT jsonb_agg(
      CASE WHEN slide->>'id' IN ('monte-seu-kit', 'monte-seu-kit-natalino', 'monte-seu-kit-religioso')
        THEN jsonb_set(slide, '{active}', 'false'::jsonb)
        ELSE slide
      END
      ORDER BY position
    )
    FROM jsonb_array_elements(settings->'home'->'heroSlides') WITH ORDINALITY item(slide, position)
  )
), updated_at = now()
WHERE id = 'default'
  AND jsonb_array_length(settings->'home'->'heroSlides') > 0;

-- Encerra o cupom secreto que aparecia na árvore do catálogo de Natal.
UPDATE public.coupons SET active = false WHERE code = 'NATALHELLOU5';

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
