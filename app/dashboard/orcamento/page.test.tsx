import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import QuickQuotePage from './page';

const norm = (value: string | null) => (value ?? '').replace(/\s/g, ' ');

const okOutcome = {
  status: 'ok',
  quote: {
    unitCost: { filament: 5, energy: 1, wear: 2, labor: 8, total: 18 },
    quantity: 1,
    options: [
      { markup: 2, unitPrice: 36, totalPrice: 36 },
      { markup: 2.5, unitPrice: 45, totalPrice: 45 },
      { markup: 3, unitPrice: 54, totalPrice: 54 },
      { markup: 3.5, unitPrice: 64, totalPrice: 64 },
    ],
  },
  replies: [
    { markup: 2, text: 'Resposta dois' },
    { markup: 2.5, text: 'Resposta dois e meio' },
    { markup: 3, text: 'Resposta três' },
    { markup: 3.5, text: 'Resposta três e meio' },
  ],
  notes: [],
  hasLink: false,
  input: { weightGrams: 42, hours: 3, minutes: 20, quantity: 1 },
};

const needsData = {
  status: 'needs_data',
  missing: ['weight', 'time'],
  outOfRange: false,
  helpText: 'Me diga o peso e o tempo, por exemplo: 42g 3h20.',
  notes: ['Lembrete: confira a licença comercial do modelo.'],
  hasLink: true,
};

function mockFetch(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: status >= 200 && status < 300, status, json: async () => body });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function submit(text: string) {
  fireEvent.change(screen.getByRole('textbox', { name: /mensagem/i }), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Calcular' }));
}

beforeEach(() => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('orçamento rápido page', () => {
  it('disables Calcular while the message is empty', () => {
    render(<QuickQuotePage />);
    const button = screen.getByRole('button', { name: 'Calcular' });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: /mensagem/i }), { target: { value: '   ' } });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: /mensagem/i }), { target: { value: '42g 3h20' } });
    expect(button).toBeEnabled();
  });

  it('shows the four options and copies the exact reply of the chosen one', async () => {
    const fetchMock = mockFetch(200, okOutcome);
    render(<QuickQuotePage />);
    submit('42g 3h20');
    await screen.findByText('2,5×');
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/quote', expect.objectContaining({ method: 'POST', body: JSON.stringify({ message: '42g 3h20' }) }));
    const prices = screen.getAllByTestId('unit-price').map((el) => norm(el.textContent));
    expect(prices).toEqual(['R$ 36,00', 'R$ 45,00', 'R$ 54,00', 'R$ 64,00']);
    const buttons = screen.getAllByRole('button', { name: /Copiar resposta/ });
    expect(buttons).toHaveLength(4);
    fireEvent.click(buttons[1]);
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Resposta dois e meio'));
    expect(await screen.findByText('Copiado!')).toBeVisible();
  });

  it('shows the total when quantity is greater than one', async () => {
    mockFetch(200, {
      ...okOutcome,
      quote: { ...okOutcome.quote, quantity: 3, options: okOutcome.quote.options.map((o) => ({ ...o, totalPrice: o.unitPrice * 3 })) },
      input: { ...okOutcome.input, quantity: 3 },
    });
    render(<QuickQuotePage />);
    submit('42g 3h20 3 unidades');
    await screen.findByText('2,5×');
    expect(screen.getAllByTestId('total-price').map((el) => norm(el.textContent))).toContain('Total (3 un.): R$ 135,00');
  });

  it('shows what the engine read above the options', async () => {
    mockFetch(200, { ...okOutcome, input: { ...okOutcome.input, quantity: 3 } });
    render(<QuickQuotePage />);
    submit('42g 3h20 3 unidades');
    expect(await screen.findByTestId('read-input')).toHaveTextContent('Li: 42 g · 3h20 · 3 unidades');
  });

  it.each([
    [{ weightGrams: 42.5, hours: 1, minutes: 0, quantity: 1 }, 'Li: 42,5 g · 1h · 1 unidade'],
    [{ weightGrams: 10, hours: 0, minutes: 45, quantity: 2 }, 'Li: 10 g · 45min · 2 unidades'],
    [{ weightGrams: 10, hours: 2, minutes: 5, quantity: 1 }, 'Li: 10 g · 2h05 · 1 unidade'],
    [{ weightGrams: 10, hours: 1.5, minutes: 0, quantity: 1 }, 'Li: 10 g · 1,5h · 1 unidade'],
  ])('formats the read line for %j', async (input, line) => {
    mockFetch(200, { ...okOutcome, input });
    render(<QuickQuotePage />);
    submit('x');
    expect(await screen.findByTestId('read-input')).toHaveTextContent(line);
  });

  it('shows help text and notes without prices when data is missing', async () => {
    mockFetch(200, needsData);
    render(<QuickQuotePage />);
    submit('Oi! https://makerworld.com/pt/models/1');
    expect(await screen.findByText(needsData.helpText)).toBeVisible();
    expect(screen.getByText(needsData.notes[0])).toBeVisible();
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Copiar resposta/ })).not.toBeInTheDocument();
  });

  it('shows the cost breakdown inside a collapsible block', async () => {
    mockFetch(200, okOutcome);
    const { container } = render(<QuickQuotePage />);
    submit('42g 3h20');
    await screen.findByText('2,5×');
    expect(container.querySelector('details')).not.toBeNull();
    expect(screen.getByText('Custos (uso interno)')).toBeInTheDocument();
    expect(screen.queryByText(/só para você/)).not.toBeInTheDocument();
  });

  it.each([[429, 'Muitas tentativas. Aguarde um pouco.'], [500, 'Erro interno ao calcular.']])('shows the error message for status %s', async (status, error) => {
    mockFetch(status, { error });
    render(<QuickQuotePage />);
    submit('42g 3h20');
    expect(await screen.findByRole('alert')).toHaveTextContent(error);
    expect(screen.getByRole('button', { name: 'Calcular' })).toBeEnabled();
  });

  it('shows a friendly message on network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<QuickQuotePage />);
    submit('42g 3h20');
    expect(await screen.findByRole('alert')).toHaveTextContent(/conexão/i);
  });

  it('limits the message to 4000 characters', () => {
    render(<QuickQuotePage />);
    expect(screen.getByRole('textbox', { name: /mensagem/i })).toHaveAttribute('maxlength', '4000');
  });
});
