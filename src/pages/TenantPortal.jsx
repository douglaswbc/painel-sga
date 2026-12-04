import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  QrCode,
  Receipt,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { assinaturaService } from '../services/assinatura';

const formatBrl = (value) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));

const formatDateBr = (dateStr) => {
  if (!dateStr) return '—';
  const clean = String(dateStr).slice(0, 10);
  const [y, m, d] = clean.split('-');
  return y && m && d ? `${d}/${m}/${y}` : dateStr;
};

export default function TenantPortal() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);
  const [portal, setPortal] = useState(null);
  const [generatingId, setGeneratingId] = useState(null);

  const loadPortal = useCallback(async () => {
    if (!token) {
      setErrorState({ message: 'Link do portal inválido.', disabled: false });
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setErrorState(null);
      const res = await assinaturaService.getTenantPortal(token);
      setPortal(res);
    } catch (err) {
      setPortal(null);
      setErrorState({
        message: err.message || 'Não foi possível carregar este portal.',
        disabled: err?.data?.code === 'PORTAL_DISABLED',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  const handlePayOrSecondCopy = async (charge) => {
    if (!charge.pix_expired && charge.pay_url) {
      window.open(charge.pay_url, '_blank', 'noopener,noreferrer');
      return;
    }

    setGeneratingId(charge.id);
    try {
      const res = await assinaturaService.generateSecondCopyPix(token, charge.id);
      const targetUrl = res?.payment_link || res?.pay_url;
      toast.success('2ª via de PIX gerada com sucesso!');
      await loadPortal();
      if (targetUrl) {
        window.open(targetUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      toast.error(err.message || 'Não foi possível gerar a 2ª via do PIX.');
    } finally {
      setGeneratingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f5f7] p-6">
        <Loader2 className="animate-spin text-[#0066cc]" size={36} />
      </div>
    );
  }

  if (errorState || !portal) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f5f7] px-4 py-10">
        <div className="w-full max-w-md rounded-[18px] border border-black/10 bg-white p-8 text-center">
          <div
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full border ${
              errorState?.disabled
                ? 'border-amber-200 bg-amber-50 text-amber-700'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {errorState?.disabled ? <ShieldAlert size={26} /> : <AlertTriangle size={26} />}
          </div>
          <h1 className="mt-4 text-xl font-semibold text-[#1d1d1f]">
            {errorState?.disabled ? 'Portal desativado' : 'Portal indisponível'}
          </h1>
          <p className="mt-2 text-sm text-[#66666a]">
            {errorState?.message || 'Não foi possível localizar seus dados.'}
          </p>
        </div>
      </div>
    );
  }

  const abertas = portal.cobrancas_abertas || [];
  const pagas = portal.cobrancas_pagas || [];

  return (
    <div className="min-h-screen bg-[#f5f5f7] px-4 py-8 text-[#1d1d1f] sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Cabeçalho */}
        <header className="rounded-[18px] border border-black/10 bg-white p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0066cc]">
                {portal.empresa?.nome || 'Portal do Cliente'}
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#1d1d1f]">
                Olá, {portal.locatario?.nome_completo}
              </h1>
              <p className="mt-0.5 text-sm text-[#66666a]">
                Consulte suas cobranças pagas, faturas em aberto e emita 2ª via de PIX.
              </p>
            </div>
            <button
              type="button"
              onClick={loadPortal}
              className="inline-flex items-center gap-1.5 self-start rounded-full border border-black/15 px-3.5 py-2 text-xs font-medium text-[#1d1d1f] hover:bg-[#f5f5f7]"
            >
              <RefreshCw size={14} /> Atualizar
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-black/10 pt-5">
            <div className="rounded-xl bg-[#f5f5f7] p-3.5">
              <div className="text-xs text-[#66666a]">Em aberto ({portal.resumo?.qtd_abertas || 0})</div>
              <div className="mt-1 text-lg font-semibold text-[#1d1d1f]">
                {formatBrl(portal.resumo?.total_aberto)}
              </div>
            </div>
            <div className="rounded-xl bg-[#f5f5f7] p-3.5">
              <div className="text-xs text-[#66666a]">Total pago ({portal.resumo?.qtd_pagas || 0})</div>
              <div className="mt-1 text-lg font-semibold text-emerald-700">
                {formatBrl(portal.resumo?.total_pago)}
              </div>
            </div>
          </div>
        </header>

        {/* Cobranças em aberto / 2ª via */}
        <section className="rounded-[18px] border border-black/10 bg-white overflow-hidden">
          <div className="flex items-center gap-2 border-b border-black/10 px-6 py-4">
            <QrCode size={18} className="text-[#0066cc]" />
            <h2 className="text-base font-semibold text-[#1d1d1f]">Cobranças em aberto</h2>
          </div>

          {abertas.length === 0 ? (
            <div className="px-6 py-8 text-center text-sm text-[#66666a]">
              Nenhuma cobrança em aberto no momento. Tudo em dia!
            </div>
          ) : (
            <div className="divide-y divide-black/10">
              {abertas.map((c) => {
                const isOverdue = c.status === 'atrasado';
                return (
                  <div
                    key={c.id}
                    className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold text-[#1d1d1f]">
                          {formatBrl(c.valor)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            isOverdue
                              ? 'border-red-200 bg-red-50 text-red-700'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          <Clock size={12} />
                          {isOverdue ? 'Atrasada' : 'Pendente'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#66666a]">
                        Vencimento: <strong className="text-[#1d1d1f]">{formatDateBr(c.data_vencimento)}</strong>
                        {c.pix_expired ? ' · PIX expirado (gere uma 2ª via)' : ''}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={generatingId === c.id}
                      onClick={() => handlePayOrSecondCopy(c)}
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {generatingId === c.id ? (
                        <Loader2 className="animate-spin" size={14} />
                      ) : (
                        <ExternalLink size={14} />
                      )}
                      {c.pix_expired ? 'Gerar 2ª via PIX' : 'Pagar PIX'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Histórico de cobranças pagas */}
        <section className="rounded-[18px] border border-black/10 bg-white overflow-hidden">
          <div className="flex items-center gap-2 border-b border-black/10 px-6 py-4">
            <Receipt size={18} className="text-emerald-700" />
            <h2 className="text-base font-semibold text-[#1d1d1f]">Histórico de cobranças pagas</h2>
          </div>

          {pagas.length === 0 ? (
            <div className="px-6 py-8 text-center text-sm text-[#66666a]">
              Nenhum pagamento confirmado registrado ainda.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f5f5f7] text-xs uppercase tracking-wider text-[#66666a]">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Vencimento</th>
                    <th className="px-6 py-3 font-semibold">Pago em</th>
                    <th className="px-6 py-3 font-semibold">Valor</th>
                    <th className="px-6 py-3 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10">
                  {pagas.map((c) => (
                    <tr key={c.id} className="hover:bg-[#fafafc]">
                      <td className="px-6 py-3.5 text-[#1d1d1f]">{formatDateBr(c.data_vencimento)}</td>
                      <td className="px-6 py-3.5 text-[#66666a]">
                        {formatDateBr(c.data_pagamento || c.data_vencimento)}
                      </td>
                      <td className="px-6 py-3.5 font-medium text-[#1d1d1f]">{formatBrl(c.valor)}</td>
                      <td className="px-6 py-3.5 text-right">
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 size={12} /> Pago
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
