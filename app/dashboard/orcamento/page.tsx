'use client';

import { useState } from 'react';
import { AlertTriangle, Check, Copy, Loader2, ReceiptText } from 'lucide-react';
import type { QuoteOutcome } from '@/lib/quote-engine';

const MAX_MESSAGE_LENGTH = 4000;

const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
const markupLabel = (markup: number) => `${new Intl.NumberFormat('pt-BR').format(markup)}×`;
const num = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value);

/** Tempo como o dono escreve: 3h20, 1h, 45min. */
function timeLabel(hours: number, minutes: number) {
  if (hours === 0) return `${num(minutes)}min`;
  if (minutes === 0) return `${num(hours)}h`;
  return `${num(hours)}h${String(minutes).padStart(2, '0')}`;
}

/** Linha "Li: 42 g · 3h20 · 3 unidades" com o que o motor entendeu da mensagem. */
function readLine(input: { weightGrams: number; hours: number; minutes: number; quantity: number }) {
  const units = input.quantity === 1 ? '1 unidade' : `${input.quantity} unidades`;
  return `Li: ${num(input.weightGrams)} g · ${timeLabel(input.hours, input.minutes)} · ${units}`;
}

export default function QuickQuotePage() {
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState<QuoteOutcome | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  async function calculate() {
    if (!message.trim() || loading) return;
    setLoading(true);
    setError('');
    setOutcome(null);
    setCopied(null);
    try {
      const response = await fetch('/api/admin/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data.status !== 'string') {
        setError(typeof data?.error === 'string' ? data.error : 'Não foi possível calcular agora. Tente de novo.');
      } else {
        setOutcome(data as QuoteOutcome);
      }
    } catch {
      setError('Sem conexão com o servidor. Confira a internet e tente de novo.');
    } finally {
      setLoading(false);
    }
  }

  async function copyReply(markup: number, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(markup);
      setTimeout(() => setCopied((current) => (current === markup ? null : current)), 2000);
    } catch {
      setError('Não consegui copiar. Selecione o texto e copie manualmente.');
    }
  }

  const notes = outcome?.notes ?? [];

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-8 sm:py-8">
      <header className="rounded-3xl bg-gradient-to-r from-[#e51683] to-[#ff812f] p-5 text-white shadow-lg sm:p-8">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-widest"><ReceiptText size={18} /> Orçamento</div>
        <h1 className="text-2xl font-bold sm:text-3xl">Orçamento rápido</h1>
        <p className="mt-2 text-white/90">Cole a mensagem do cliente (com peso e tempo, ex.: 42g 3h20) e receba o preço pronto para responder.</p>
      </header>

      <form
        onSubmit={(event) => { event.preventDefault(); void calculate(); }}
        className="space-y-3 rounded-3xl border border-pink-100 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-6"
      >
        <label htmlFor="quote-message" className="block font-semibold">Mensagem do cliente</label>
        <textarea
          id="quote-message"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={MAX_MESSAGE_LENGTH}
          rows={8}
          placeholder="Cole aqui a conversa do WhatsApp..."
          className="w-full rounded-xl border border-pink-200 p-3 text-base leading-relaxed dark:border-slate-600 dark:bg-slate-800"
        />
        <button
          type="submit"
          disabled={!message.trim() || loading}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#e51683] px-5 py-3 text-base font-semibold text-white disabled:opacity-50"
        >
          {loading ? <><Loader2 size={18} className="animate-spin" /> Calculando...</> : 'Calcular'}
        </button>
      </form>

      <div aria-live="polite" className="space-y-5">
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">{error}</div>}

        {notes.length > 0 && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
            <div className="mb-1 flex items-center gap-2 font-semibold"><AlertTriangle size={18} /> Atenção</div>
            <ul className="list-disc space-y-1 pl-5 text-sm">{notes.map((note) => <li key={note}>{note}</li>)}</ul>
          </div>
        )}

        {outcome?.status === 'needs_data' && (
          <p className="rounded-2xl border border-pink-100 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">{outcome.helpText}</p>
        )}

        {outcome?.status === 'ok' && (
          <>
            <p data-testid="read-input" className="text-sm text-slate-600 dark:text-slate-300">{readLine(outcome.input)}</p>
            <section className="grid gap-4 sm:grid-cols-2" aria-label="Opções de preço">
              {outcome.quote.options.map((option) => {
                const reply = outcome.replies.find((item) => item.markup === option.markup);
                return (
                  <article key={option.markup} className="flex flex-col gap-3 rounded-2xl border border-pink-100 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="rounded-full bg-pink-50 px-3 py-1 text-sm font-semibold text-[#c51572] dark:bg-slate-800">{markupLabel(option.markup)}</span>
                      <span data-testid="unit-price" className="text-2xl font-bold text-[#c51572]">{money(option.unitPrice)}</span>
                    </div>
                    {outcome.quote.quantity > 1 && (
                      <p data-testid="total-price" className="text-sm text-slate-600 dark:text-slate-300">Total ({outcome.quote.quantity} un.): {money(option.totalPrice)}</p>
                    )}
                    {reply && (
                      <button
                        type="button"
                        onClick={() => void copyReply(option.markup, reply.text)}
                        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-pink-200 px-4 py-3 font-semibold text-[#c51572] dark:border-slate-600"
                      >
                        {copied === option.markup ? <><Check size={18} /> Copiado!</> : <><Copy size={18} /> Copiar resposta <span className="sr-only">({markupLabel(option.markup)})</span></>}
                      </button>
                    )}
                  </article>
                );
              })}
            </section>

            <details className="rounded-2xl border border-pink-100 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
              <summary className="cursor-pointer font-semibold">Custos (uso interno)</summary>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <dt>Filamento</dt><dd className="text-right">{money(outcome.quote.unitCost.filament)}</dd>
                <dt>Energia</dt><dd className="text-right">{money(outcome.quote.unitCost.energy)}</dd>
                <dt>Desgaste</dt><dd className="text-right">{money(outcome.quote.unitCost.wear)}</dd>
                <dt>Mão de obra</dt><dd className="text-right">{money(outcome.quote.unitCost.labor)}</dd>
                <dt className="font-semibold">Total por unidade</dt><dd className="text-right font-semibold">{money(outcome.quote.unitCost.total)}</dd>
              </dl>
            </details>
          </>
        )}
      </div>
    </main>
  );
}
