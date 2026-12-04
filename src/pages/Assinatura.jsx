import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { assinaturaService } from '../services/assinatura';

const formatBrl = (value) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));

const formatDateBr = (dateStr) => {
  if (!dateStr) return '—';
  const clean = String(dateStr).slice(0, 10);
  const [y, m, d] = clean.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
};

const STATUS_BADGE = {
  ativa: { label: 'Ativa', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  trial: { label: 'Período de teste', cls: 'bg-blue-50 text-[#0066cc] border-blue-200' },
  aviso: { label: 'Em aviso (vencida)', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  suspensa: { label: 'Suspensa', cls: 'bg-red-50 text-red-700 border-red-200' },
  pendente_ativacao: { label: 'Aguardando 1º pagamento', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  cortesia: { label: 'Cortesia', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  cancelada: { label: 'Cancelada', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const INVOICE_STATUS_BADGE = {
  pendente: { label: 'Pendente', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  pago: { label: 'Pago', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  vencido: { label: 'Vencido', cls: 'bg-red-50 text-red-700 border-red-200' },
  cancelado: { label: 'Cancelado', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const METHOD_LABEL = {
  pix: 'PIX',
  bank_transfer: 'PIX / Transferência',
  credit_card: 'Cartão de Crédito',
  debit_card: 'Cartão de Débito',
  account_money: 'Saldo Mercado Pago',
  manual: 'Confirmação manual',
};

export default function Assinatura() {
  const { refreshProfile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [data, setData] = useState({
    subscription: null,
    plan: null,
    invoices: [],
    mp_configured: false,
  });

  const loadSubscription = useCallback(async () => {
    try {
      setLoading(true);
      const res = await assinaturaService.getMySubscription();
      setData(res);
    } catch (error) {
      toast.error(error.message || 'Erro ao carregar assinatura.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSubscription();
  }, [loadSubscription]);

  // Se retornou do Checkout Pro, verifica o pagamento automaticamente
  useEffect(() => {
    const pagamento = searchParams.get('pagamento');
    const fatura = searchParams.get('fatura');
    if (!pagamento) return;

    if (pagamento === 'sucesso' || pagamento === 'pendente') {
      assinaturaService
        .verifyPayment(fatura || undefined)
        .then(async (res) => {
          if (res?.paid) {
            toast.success('Pagamento confirmado! Sua assinatura está ativa.');
          } else {
            toast.info('Pagamento em processamento. Assim que o Mercado Pago confirmar, sua conta será atualizada.');
          }
          await Promise.all([loadSubscription(), refreshProfile?.()]);
        })
        .catch(() => {})
        .finally(() => {
          setSearchParams({}, { replace: true });
        });
    } else if (pagamento === 'falha') {
      toast.error('O pagamento não foi concluído. Você pode tentar novamente abaixo.');
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, loadSubscription, refreshProfile]);

  const handleCheckout = async (faturaId) => {
    setPaying(true);
    try {
      const res = await assinaturaService.createCheckout(faturaId);
      if (res?.checkout_url) {
        window.location.href = res.checkout_url;
      } else {
        toast.error('Não foi possível obter a URL do checkout.');
      }
    } catch (error) {
      toast.error(error.message || 'Erro ao iniciar pagamento.');
    } finally {
      setPaying(false);
    }
  };

  const handleVerify = async (faturaId) => {
    setVerifying(true);
    try {
      const res = await assinaturaService.verifyPayment(faturaId);
      if (res?.paid) {
        toast.success('Pagamento confirmado! Acesso liberado.');
      } else {
        toast.info('Ainda não identificamos a aprovação desse pagamento no Mercado Pago.');
      }
      await Promise.all([loadSubscription(), refreshProfile?.()]);
    } catch (error) {
      toast.error(error.message || 'Erro ao verificar pagamento.');
    } finally {
      setVerifying(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center p-20">
        <Loader2 className="animate-spin text-[#0066cc]" size={36} />
      </div>
    );
  }

  const sub = data.subscription;
  const plan = data.plan;
  const invoices = data.invoices || [];
  const badge = sub ? STATUS_BADGE[sub.status] || STATUS_BADGE.ativa : null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Alerta de bloqueio ou aviso */}
      {sub?.blocked && (
        <div className="rounded-[18px] border border-red-200 bg-red-50 p-5 text-red-900">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 shrink-0 text-red-600" size={22} />
            <div className="space-y-1">
              <h2 className="text-base font-semibold">
                {sub.status === 'pendente_ativacao'
                  ? 'Conclua seu primeiro pagamento para liberar o sistema'
                  : 'Sua assinatura foi suspensa por falta de pagamento'}
              </h2>
              <p className="text-sm text-red-800">
                {sub.status === 'pendente_ativacao'
                  ? 'Clique abaixo para pagar com PIX ou Cartão de Crédito via Mercado Pago. A liberação é imediata após a aprovação.'
                  : `O vencimento ocorreu em ${formatDateBr(sub.proximo_vencimento)} e o período de ${sub.dias_aviso} dias de aviso expirou. Regularize sua fatura abaixo para reativar imediatamente todas as funções e automações.`}
              </p>
            </div>
          </div>
        </div>
      )}

      {sub?.in_warning && (
        <div className="rounded-[18px] border border-amber-200 bg-amber-50 p-5 text-amber-900">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 shrink-0 text-amber-600" size={22} />
            <div className="space-y-1">
              <h2 className="text-base font-semibold">
                Período de aviso: dia {sub.dias_atraso} de {sub.dias_aviso}
              </h2>
              <p className="text-sm text-amber-800">
                Sua mensalidade venceu em <strong>{formatDateBr(sub.proximo_vencimento)}</strong>. Realize o pagamento antes de{' '}
                <strong>{formatDateBr(sub.data_bloqueio)}</strong> para evitar o bloqueio automático do painel no 4º dia.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Card principal do plano/assinatura */}
      <section className="rounded-[18px] border border-black/10 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-[#1d1d1f]">
                {sub ? sub.plano_nome : plan?.nome || 'Assinatura Painel SGA'}
              </h1>
              {badge && (
                <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                  {badge.label}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-[#66666a]">
              Pagamento recorrente mensal via Checkout Pro (PIX ou Cartão de Crédito).
            </p>
          </div>

          {sub && (
            <div className="text-left sm:text-right">
              <div className="text-2xl font-semibold text-[#1d1d1f]">
                {formatBrl(sub.valor_mensal)}
                <span className="text-sm font-normal text-[#66666a]">/mês</span>
              </div>
              <div className="mt-0.5 text-xs text-[#66666a]">
                {sub.status === 'trial' ? 'Fim do teste:' : 'Próximo vencimento:'}{' '}
                <strong className="text-[#1d1d1f]">{formatDateBr(sub.proximo_vencimento)}</strong>
              </div>
            </div>
          )}
        </div>

        {!sub ? (
          <div className="mt-5 rounded-xl border border-black/10 bg-[#f5f5f7] p-4 text-sm text-[#555559]">
            Sua conta foi criada diretamente pelo administrador e não possui cobrança automática vinculada no momento.
          </div>
        ) : (
          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-black/10 pt-5">
            {sub.status !== 'cortesia' && (
              <>
                <button
                  type="button"
                  disabled={paying || !data.mp_configured}
                  onClick={() => handleCheckout()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {paying ? <Loader2 className="animate-spin" size={16} /> : <CreditCard size={16} />}
                  {sub.blocked || sub.in_warning ? 'Regularizar agora (PIX ou Cartão)' : 'Pagar / Renovar agora'}
                  <ExternalLink size={14} />
                </button>

                <button
                  type="button"
                  disabled={verifying || !data.mp_configured}
                  onClick={() => handleVerify()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-black/15 bg-white px-4 py-2.5 text-sm font-medium text-[#1d1d1f] transition hover:bg-[#f5f5f7] disabled:opacity-50"
                >
                  {verifying ? <Loader2 className="animate-spin" size={16} /> : <RefreshCw size={16} />}
                  Já paguei — verificar
                </button>
              </>
            )}

            {!data.mp_configured && (
              <span className="text-xs text-amber-800">
                Checkout Mercado Pago aguardando configuração do administrador.
              </span>
            )}
          </div>
        )}
      </section>

      {/* Histórico de faturas */}
      <section className="rounded-[18px] border border-black/10 bg-white overflow-hidden">
        <div className="border-b border-black/10 px-6 py-4">
          <h2 className="text-base font-semibold text-[#1d1d1f]">Histórico de faturas</h2>
        </div>

        {invoices.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#66666a]">
            Nenhuma fatura gerada até o momento.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f5f5f7] text-xs uppercase tracking-wider text-[#66666a]">
                <tr>
                  <th className="px-6 py-3 font-semibold">Vencimento</th>
                  <th className="px-6 py-3 font-semibold">Valor</th>
                  <th className="px-6 py-3 font-semibold">Status</th>
                  <th className="px-6 py-3 font-semibold">Método</th>
                  <th className="px-6 py-3 font-semibold text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10">
                {invoices.map((inv) => {
                  const invBadge = INVOICE_STATUS_BADGE[inv.status] || INVOICE_STATUS_BADGE.pendente;
                  return (
                    <tr key={inv.id} className="hover:bg-[#fafafc]">
                      <td className="px-6 py-3.5 font-medium text-[#1d1d1f]">
                        {formatDateBr(inv.data_vencimento)}
                      </td>
                      <td className="px-6 py-3.5 text-[#1d1d1f]">{formatBrl(inv.valor)}</td>
                      <td className="px-6 py-3.5">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${invBadge.cls}`}>
                          {inv.status === 'pago' ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                          {invBadge.label}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-[#66666a]">
                        {inv.metodo_pagamento ? METHOD_LABEL[inv.metodo_pagamento] || inv.metodo_pagamento : '—'}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        {inv.status === 'pendente' && data.mp_configured ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={paying}
                              onClick={() => handleCheckout(inv.id)}
                              className="rounded-full bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                            >
                              Pagar
                            </button>
                            <button
                              type="button"
                              disabled={verifying}
                              onClick={() => handleVerify(inv.id)}
                              className="rounded-full border border-black/15 px-3 py-1.5 text-xs font-medium text-[#1d1d1f] hover:bg-[#f5f5f7]"
                            >
                              Verificar
                            </button>
                          </div>
                        ) : inv.paid_at ? (
                          <span className="text-xs text-[#66666a]">
                            Pago em {formatDateBr(inv.paid_at)}
                          </span>
                        ) : (
                          <span className="text-xs text-[#66666a]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
