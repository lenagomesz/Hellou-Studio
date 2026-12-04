import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// Heavy children fetch data on their own; the price math does not depend on them.
vi.mock('@/components/admin/CatalogAssistant', () => ({ CatalogAssistant: () => null }));
vi.mock('@/components/admin/MarketAnalysis', () => ({ MarketAnalysis: () => null }));

import CalculadoraPage from './page';

const norm = (value: string | null) => (value ?? '').replace(/\s/g, ' ');

// The page's labels are not linked to their inputs, so find the input next to the label.
const field = (label: string) => screen.getByText(label).parentElement!.querySelector('input')!;

afterEach(() => cleanup());

describe('calculadora page', () => {
  it('suggests 36 / 45 / 54 / 64 for 42 g and 3h20 with the default costs', () => {
    render(<CalculadoraPage />);
    fireEvent.change(field('Peso (gramas)'), { target: { value: '42' } });
    fireEvent.change(field('Tempo (horas)'), { target: { value: '3' } });
    fireEvent.change(field('Tempo (minutos)'), { target: { value: '20' } });

    const heading = screen.getByText('Sugestões de preço');
    const prices = Array.from(heading.parentElement!.querySelectorAll('button p:last-child')).map((el) => norm(el.textContent));
    expect(prices).toEqual(['R$ 36,00', 'R$ 45,00', 'R$ 54,00', 'R$ 64,00']);
  });
});
