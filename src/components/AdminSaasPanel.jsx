import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  DollarSign,
  Key,
  Loader2,
  Save,
  ShieldCheck,
  Users,
  Globe,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { assinaturaService } from '../services/assinatura';
import { FIELD_LIMITS, adminPlanSchema, validateWithZod } from '../utils/formSchemas';
import { CharCounter } from './ui/Input';

const formatBrl = (value) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));

const formatDateBr = (dateStr) => {
  if (!dateStr) return '—';
  const clean = String(dateStr).slice(0, 10);
  const [y, m, d] = clean.split('-');
  return y && m && d ? `${d}/${m}/${y}` : dateStr;
};

export default function AdminSaasPanel() {
  const { refreshProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [savingPlan, setSavingPlan] = useState(false);
  const [savingMp, setSavingMp] = useState(false);
  const [togglingPortal, setTogglingPortal] = useState(false);
  const [tenantPortalEnabled, setTenantPortalEnabled] = useState(false);
  const [confirmingId, setConfirmingId] = useState(null);

  const [stats, setStats] = useState({
    ativas: 0,
    trial: 0,
    aviso: 0,
    suspensas: 0,
    cortesia: 0,
    pendentes: 0,
    receita_mes: 0,
  });
  const [invoices, setInvoices] = useState([]);
  const [mpConfig, setMpConfig] = useState({
    configured: false,
    sandbox: false,
    has_webhook_secret: false,
    masked_token: null,
    webhook_url: '',
  });

  const [planForm, setPlanForm] = useState({
    nome: 'Plano Completo SGA',
    descricao: '',
    valor_mensal: '99.90',
    dias_trial: 7,
    dias_aviso: 3,
    ativo: true,
  });

  const [mpForm, setMpForm] = useState({
    access_token: '',
    webhook_secret: '',
    sandbox: false,
  });

  const loadSummary = useCallback(async () => {
    try {
      setLoading(true);
      const res = await assinaturaService.getAdminSaasSummary();
      if (res?.stats) setStats(res.stats);
      if (typeof res?.tenant_portal_enabled === 'boolean') {
        setTenantPortalEnabled(res.tenant_portal_enabled);
      }
      if (res?.recent_invoices) setInvoices(res.recent_invoices);
      if (res?.mp_config) {
        setMpConfig(res.mp_config);
        setMpForm((prev) => ({ ...prev, sandbox: Boolean(res.mp_config.sandbox) }));
      }
      if (res?.plan) {
        setPlanForm({
          nome: res.plan.nome || 'Plano Completo SGA',
          descricao: res.plan.descricao || '',
          valor_mensal: String(res.plan.valor_mensal ?? 99.9),
          dias_trial: Number(res.plan.dias_trial ?? 7),
          dias_aviso: Number(res.plan.dias_aviso ?? 3),
          ativo: Boolean(res.plan.ativo),
        });
      }
    } catch (error) {
      toast.error(error.message || 'Erro ao carregar configurações SaaS.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleSavePlan = async (e) => {
    e.preventDefault();
    const check = validateWithZod(adminPlanSchema, {
      nome: planForm.nome,
      descricao: planForm.descricao || null,
      valor_mensal: planForm.valor_mensal,
      dias_trial: planForm.dias_trial,
      dias_aviso: planForm.dias_aviso,
      ativo: Boolean(planForm.ativo),
    });
    if (!check.success) {
      toast.error(check.firstError);
      return;
    }
    setSavingPlan(true);
    try {
      await assinaturaService.updateAdminPlan({
        nome: planForm.nome,
        descricao: planForm.descricao || null,
        valor_mensal: Number(planForm.valor_mensal),
        dias_trial: Number(planForm.dias_trial),
        dias_aviso: Number(planForm.dias_aviso),
        ativo: Boolean(planForm.ativo),
      });
      toast.success('Plano mensal atualizado!');
      loadSummary();
    } catch (error) {
      toast.error(error.message || 'Erro ao salvar plano.');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleSaveMp = async (e) => {
    e.preventDefault();
    setSavingMp(true);
    try {
      const payload = { sandbox: Boolean(mpForm.sandbox) };
      if (mpForm.access_token.trim()) payload.access_token = mpForm.access_token.trim();
      if (mpForm.webhook_secret.trim()) payload.webhook_secret = mpForm.webhook_secret.trim();

      const res = await assinaturaService.updateAdminMpConfig(payload);
      if (res?.mp_config) setMpConfig(res.mp_config);
      setMpForm((prev) => ({ ...prev, access_token: '', webhook_secret: '' }));
      toast.success('Credenciais do Mercado Pago da plataforma salvas!');
    } catch (error) {
      toast.error(error.message || 'Erro ao salvar Mercado Pago da plataforma.');
    } finally {
      setSavingMp(false);
    }
  };

  const handleConfirmInvoice = async (faturaId) => {
    setConfirmingId(faturaId);
    try {
      await assinaturaService.confirmAdminInvoice(faturaId);
      toast.success('Fatura confirmada e assinatura renovada!');
      loadSummary();
    } catch (error) {
      toast.error(error.message || 'Erro ao confirmar fatura.');
    } finally {
      setConfirmingId(null);
    }
  };

  const handleTogglePortal = async () => {
    const next = !tenantPortalEnabled;
    setTogglingPortal(true);
    try {
      const res = await assinaturaService.toggleTenantPortal(next);
      setTenantPortalEnabled(Boolean(res?.tenant_portal_enabled));
      await refreshProfile?.();
      toast.success(
        next
          ? 'Portal público do locatário ativado!'
          : 'Portal público do locatário desativado!',
      );
    } catch (error) {
      toast.error(error.message || 'Erro ao alterar configuração do portal.');
    } finally {
      setTogglingPortal(false);
    }
  };

  const copyWebhookUrl = async () => {
    if (!mpConfig.webhook_url) return;
    try {
      await navigator.clipboard.writeText(mpConfig.webhook_url);
      toast.success('URL do webhook copiada!');
    } catch {
      toast.info(mpConfig.webhook_url);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center p-16">
        <Loader2 className="animate-spin text-accent" size={34} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-700 bg-card p-4">
          <div className="text-xs font-medium text-slate-500">Assinaturas Ativas</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-600">{stats.ativas}</div>
        </div>
        <div className="rounded-xl border border-slate-700 bg-card p-4">
          <div className="text-xs font-medium text-slate-500">Em Teste (Trial)</div>
          <div className="mt-1 text-2xl font-semibold text-[#0066cc]">{stats.trial}</div>
        </div>
        <div className="rounded-xl border border-slate-700 bg-card p-4">
          <div className="text-xs font-medium text-slate-500">Em Aviso (3d)</div>
          <div className="mt-1 text-2xl font-semibold text-amber-600">{stats.aviso}</div>
        </div>
        <div className="rounded-xl border border-slate-700 bg-card p-4">
          <div className="text-xs font-medium text-slate-500">Suspensas</div>
          <div className="mt-1 text-2xl font-semibold text-red-600">{stats.suspensas}</div>
        </div>
        <div className="col-span-2 rounded-xl border border-slate-700 bg-card p-4 lg:col-span-1">
          <div className="text-xs font-medium text-slate-500">Receita no Mês</div>
          <div className="mt-1 text-2xl font-semibold text-white">{formatBrl(stats.receita_mes)}</div>
        </div>
      </div>

      {/* Toggle do Portal Público do Locatário */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-700 bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0066cc]">
            <Globe size={20} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-white">Portal Público do Locatário (/portal/:token)</h2>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                  tenantPortalEnabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-slate-100 text-slate-600'
                }`}
              >
                {tenantPortalEnabled ? 'Ativo' : 'Desativado'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Permite que clientes consultem cobranças pagas, faturas em aberto e gerem 2ª via de PIX pelo link exclusivo sem login.
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={tenantPortalEnabled}
          disabled={togglingPortal}
          onClick={handleTogglePortal}
          className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
            tenantPortalEnabled ? 'bg-blue-600' : 'bg-slate-300'
          }`}
          title={tenantPortalEnabled ? 'Desativar portal do locatário' : 'Ativar portal do locatário'}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
              tenantPortalEnabled ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Configuração do Plano Único */}
        <form onSubmit={handleSavePlan} className="space-y-4 rounded-xl border border-slate-700 bg-card p-6">
          <div className="flex items-center gap-2 border-b border-slate-700 pb-3">
            <CreditCard size={18} className="text-[#0066cc]" />
            <h2 className="text-base font-semibold text-white">Plano Único de Assinatura</h2>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-500">Nome do plano</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={FIELD_LIMITS.planoNome}
              className="w-full rounded-lg border border-slate-600 bg-input px-3 py-2 text-sm text-white outline-none focus:border-accent"
              value={planForm.nome}
              onChange={(e) => setPlanForm({ ...planForm, nome: e.target.value })}
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="block text-xs text-slate-500">Descrição exibida no cadastro</label>
              <CharCounter value={planForm.descricao} max={FIELD_LIMITS.planoDescricao} />
            </div>
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.planoDescricao}
              className="w-full rounded-lg border border-slate-600 bg-input px-3 py-2 text-sm text-white outline-none focus:border-accent"
              value={planForm.descricao}
              onChange={(e) => setPlanForm({ ...planForm, descricao: e.target.value })}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-slate-500">Valor mensal (R$)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                className="w-full rounded-lg border border-slate-600 bg-input px-3 py-2 text-sm text-white outline-none focus:border-accent"
                value={planForm.valor_mensal}
                onChange={(e) => setPlanForm({ ...planForm, valor_mensal: e.target.value })}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-500">Dias de teste (Trial)</label>
              <input
                type="number"
                min="0"
                max="90"
                required
                className="w-full rounded-lg border border-slate-600 bg-input px-3 py-2 text-sm text-white outline-none focus:border-accent"
                value={planForm.dias_trial}
                onChange={(e) => setPlanForm({ ...planForm, dias_trial: e.target.value })}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-500">Dias de aviso</label>
              <input
                type="number"
                min="0"
                max="30"
                required
                className="w-full rounded-lg border border-slate-600 bg-input px-3 py-2 text-sm text-white outline-none focus:border-accent"
                value={planForm.dias_aviso}
                onChange={(e) => setPlanForm({ ...planForm, dias_aviso: e.target.value })}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={planForm.ativo}
              onChange={(e) => setPlanForm({ ...planForm, ativo: e.target.checked })}
            />
            Auto-cadastro público ativo (/cadastro)
          </label>

          <button
            type="submit"
            disabled={savingPlan}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {savingPlan ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
            Salvar plano
          </button>
        </form>

        {/* Mercado Pago da Plataforma */}
        <form onSubmit={handleSaveMp} className="space-y-4 rounded-xl border border-slate-700 bg-card p-6">
          <div className="flex items-center justify-between border-b border-slate-700 pb-3">
            <div className="flex items-center gap-2">
              <Key size={18} className="text-[#0066cc]" />
              <h2 className="text-base font-semibold text-white">Mercado Pago da Plataforma</h2>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                mpConfig.configured
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {mpConfig.configured ? 'Configurado' : 'Não configurado'}
            </span>
          </div>

          <p className="text-xs text-slate-500">
            Credenciais da sua conta Mercado Pago para receber as mensalidades dos locadores (Checkout Pro com PIX e Cartão de Crédito).
          </p>

          <div>
            <label className="mb-1 block text-xs text-slate-500">
              Access Token {mpConfig.masked_token ? `(atual: ${mpConfig.masked_token})` : ''}
            </label>
            <input
              type="password"
              placeholder={mpConfig.configured ? 'Deixe em branco para manter o atual' : 'APP_USR-...'}
              className="w-full rounded-lg border border-slate-600 bg-input px-3 py-2 text-sm text-white outline-none focus:border-accent"
              value={mpForm.access_token}
              onChange={(e) => setMpForm({ ...mpForm, access_token: e.target.value })}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-500">
              Webhook Secret (opcional, recomendado para validar assinatura)
              {mpConfig.has_webhook_secret ? ' — configurado' : ''}
            </label>
            <input
              type="password"
              placeholder={mpConfig.has_webhook_secret ? 'Deixe em branco para manter o atual' : 'Chave secreta do webhook MP'}
              className="w-full rounded-lg border border-slate-600 bg-input px-3 py-2 text-sm text-white outline-none focus:border-accent"
              value={mpForm.webhook_secret}
              onChange={(e) => setMpForm({ ...mpForm, webhook_secret: e.target.value })}
            />
          </div>

          <div className="rounded-lg border border-slate-700 bg-input p-3">
            <div className="mb-1 text-[11px] font-medium text-slate-500">URL do Webhook no Mercado Pago</div>
            <div className="flex items-center justify-between gap-2">
              <code className="truncate font-mono text-xs text-[#1d1d1f] select-all">{mpConfig.webhook_url}</code>
              <button
                type="button"
                onClick={copyWebhookUrl}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-600 bg-white px-2.5 py-1 text-xs font-medium text-[#1d1d1f] hover:bg-slate-100"
              >
                <Copy size={12} /> Copiar
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={mpForm.sandbox}
              onChange={(e) => setMpForm({ ...mpForm, sandbox: e.target.checked })}
            />
            Usar Checkout Sandbox (apenas para testes)
          </label>

          <button
            type="submit"
            disabled={savingMp}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {savingMp ? <Loader2 className="animate-spin" size={16} /> : <ShieldCheck size={16} />}
            Salvar credenciais
          </button>
        </form>
      </div>

      {/* Últimas faturas SaaS */}
      <div className="overflow-hidden rounded-xl border border-slate-700 bg-card">
        <div className="flex items-center gap-2 border-b border-slate-700 px-6 py-4">
          <DollarSign size={18} className="text-[#0066cc]" />
          <h2 className="text-base font-semibold text-white">Últimas Faturas de Assinatura</h2>
        </div>

        {invoices.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">Nenhuma fatura SaaS registrada ainda.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-900/50 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Locador</th>
                  <th className="px-4 py-3">Vencimento</th>
                  <th className="px-4 py-3">Valor</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Método</th>
                  <th className="px-4 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-white">{inv.usuario_nome || inv.empresa_nome || 'Locador'}</div>
                      <div className="text-xs text-slate-500">{inv.usuario_email}</div>
                    </td>
                    <td className="px-4 py-3 text-white">{formatDateBr(inv.data_vencimento)}</td>
                    <td className="px-4 py-3 text-white">{formatBrl(inv.valor)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${
                          inv.status === 'pago'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {inv.status === 'pago' ? 'Pago' : 'Pendente'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{inv.metodo_pagamento || '—'}</td>
                    <td className="px-4 py-3 text-right">
                      {inv.status !== 'pago' ? (
                        <button
                          type="button"
                          disabled={confirmingId === inv.id}
                          onClick={() => handleConfirmInvoice(inv.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {confirmingId === inv.id ? <Loader2 className="animate-spin" size={12} /> : <CheckCircle2 size={12} />}
                          Confirmar pago
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500">Pago em {formatDateBr(inv.paid_at)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
