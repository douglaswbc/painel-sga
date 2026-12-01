import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Copy,
  CreditCard,
  ExternalLink,
  Filter,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import { api } from '../services/api';

const META_BILLING_HUB_URL = 'https://business.facebook.com/billing_hub/accounts';

const toDateInputValue = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const parseLocalDateInput = (value, endOfDay = false) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  if (Number.isNaN(date.getTime())) return null;
  return date;
};

const periodBounds = (period, customStart, customEnd) => {
  const today = new Date();
  if (period === 'custom') {
    const startDate = parseLocalDateInput(customStart, false);
    const endDate = parseLocalDateInput(customEnd, true);
    if (!startDate || !endDate) {
      return { error: 'Informe a data inicial e a data final para filtrar.' };
    }
    const rangeDays = (endDate.getTime() - startDate.getTime()) / 86400000;
    if (rangeDays < 0) {
      return { error: 'A data inicial deve ser anterior ou igual à data final.' };
    }
    if (rangeDays > 366) {
      return { error: 'Selecione um período personalizado de até 12 meses.' };
    }
    return { start: startDate.toISOString(), end: endDate.toISOString() };
  }
  if (period === 'today') {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return { start: start.toISOString(), end: today.toISOString() };
  }
  if (period === 'yesterday') {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    end.setMilliseconds(end.getMilliseconds() - 1);
    return { start: start.toISOString(), end: end.toISOString() };
  }
  const start = period === 'month'
    ? new Date(today.getFullYear(), today.getMonth(), 1)
    : new Date(today.getFullYear(), today.getMonth(), today.getDate() - Number(period) + 1);
  return { start: start.toISOString(), end: today.toISOString() };
};

const errorFrom = (error) => error?.message || 'Não foi possível carregar os dados.';

const formatDate = (value) => {
  if (!value) return 'Data indisponível';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Data indisponível' : date.toLocaleString('pt-BR');
};

const formatCurrencyValue = (amount, currency = 'BRL') => {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '—';
  const code = String(currency || 'BRL').toUpperCase();
  try {
    return num.toLocaleString('pt-BR', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  } catch {
    return `${code} ${num.toFixed(4)}`;
  }
};

const statusPresentation = {
  sent: { label: 'Enviada', tone: 'text-[#065f46] bg-[#ecfdf5] border-[#a7f3d0]', icon: CheckCircle2 },
  failed: { label: 'Falhou', tone: 'text-[#b91c1c] bg-[#fef2f2] border-[#fecaca]', icon: XCircle },
  sending: { label: 'Em andamento', tone: 'text-[#92400e] bg-[#fffbeb] border-[#fde68a]', icon: Clock3 },
};

const deliveryPresentation = {
  accepted: { label: 'Aceita', tone: 'text-[#0066cc] bg-[#eff6ff] border-[#bfdbfe]' },
  sent: { label: 'Enviada', tone: 'text-[#0369a1] bg-[#f0f9ff] border-[#bae6fd]' },
  delivered: { label: 'Entregue', tone: 'text-[#065f46] bg-[#ecfdf5] border-[#a7f3d0]' },
  read: { label: 'Lida', tone: 'text-[#065f46] bg-[#ecfdf5] border-[#a7f3d0]' },
  failed: { label: 'Falha na entrega', tone: 'text-[#b91c1c] bg-[#fef2f2] border-[#fecaca]' },
};

export default function ZernioOperationsCard() {
  const [period, setPeriod] = useState('month');
  const [customStartDate, setCustomStartDate] = useState(() => {
    const now = new Date();
    return toDateInputValue(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [customEndDate, setCustomEndDate] = useState(() => toDateInputValue(new Date()));
  const [categoryFilter, setCategoryFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [analytics, setAnalytics] = useState([]);
  const [activity, setActivity] = useState([]);
  const [activityPage, setActivityPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [activityTotal, setActivityTotal] = useState(0);
  const [activityTotalPages, setActivityTotalPages] = useState(1);
  const [health, setHealth] = useState(null);
  const [callbackUrl, setCallbackUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [analyticsError, setAnalyticsError] = useState('');
  const [analyticsNotice, setAnalyticsNotice] = useState('');
  const [activityError, setActivityError] = useState('');
  const [loading, setLoading] = useState(true);
  const [metaBilling, setMetaBilling] = useState(null);
  const [metaBillingError, setMetaBillingError] = useState('');

  const metaCacheRef = useRef({ key: '', data: null, error: '' });

  useEffect(() => {
    const timeout = setTimeout(() => {
      const value = searchInput.trim();
      setSearchTerm(value.length >= 2 ? value : '');
    }, 300);
    return () => clearTimeout(timeout);
  }, [searchInput]);

  const metaFilterKey = `${period}|${period === 'custom' ? `${customStartDate}|${customEndDate}` : ''}|${categoryFilter}`;

  const hasCustomFilters = Boolean(
    period === 'custom' || categoryFilter || typeFilter || statusFilter || searchInput.trim(),
  );

  const hasSgaOnlyFilters = Boolean(typeFilter || statusFilter || searchTerm);

  const resetFilters = () => {
    const now = new Date();
    setPeriod('month');
    setCustomStartDate(toDateInputValue(new Date(now.getFullYear(), now.getMonth(), 1)));
    setCustomEndDate(toDateInputValue(now));
    setCategoryFilter('');
    setTypeFilter('');
    setStatusFilter('');
    setSearchInput('');
    setSearchTerm('');
    setActivityPage(1);
  };

  const load = useCallback(async (forceMeta = false) => {
    setLoading(true);
    setAnalyticsError('');
    setAnalyticsNotice('');
    setActivityError('');
    setMetaBillingError('');

    const bounds = periodBounds(period, customStartDate, customEndDate);
    if (bounds.error) {
      setAnalytics([]);
      setActivity([]);
      setActivityTotal(0);
      setActivityTotalPages(1);
      setAnalyticsError(bounds.error);
      setActivityError(bounds.error);
      setMetaBillingError(bounds.error);
      setLoading(false);
      return;
    }

    const sharedFilters = {
      start: bounds.start,
      end: bounds.end,
      ...(categoryFilter ? { category: categoryFilter } : {}),
      ...(typeFilter ? { type: typeFilter } : {}),
      ...(searchTerm ? { search: searchTerm } : {}),
    };
    const analyticsParams = new URLSearchParams(sharedFilters);
    const activityParams = new URLSearchParams({
      ...sharedFilters,
      ...(statusFilter ? { status: statusFilter } : {}),
      page: String(activityPage),
      pageSize: '25',
    });

    const shouldFetchMeta = forceMeta || metaCacheRef.current.key !== metaFilterKey;
    const metaParams = new URLSearchParams({
      start: bounds.start,
      end: bounds.end,
      ...(categoryFilter ? { category: categoryFilter } : {}),
    });

    const [costRes, activityRes, healthRes, metaRes] = await Promise.allSettled([
      api.get(`/whatsapp/analytics?${analyticsParams.toString()}`),
      api.get(`/whatsapp/activity?${activityParams.toString()}`),
      api.get('/whatsapp/health'),
      shouldFetchMeta
        ? api.get(`/whatsapp/meta-billing-status?${metaParams.toString()}`)
        : Promise.resolve(metaCacheRef.current.data),
    ]);

    if (costRes.status === 'rejected') {
      setAnalytics([]);
      setAnalyticsError(errorFrom(costRes.reason));
    } else {
      const costData = costRes.value;
      setAnalytics(Array.isArray(costData?.analytics) ? costData.analytics : []);
      setAnalyticsNotice(costData?.message || 'Estimativa local com base nos envios registrados.');
    }

    if (activityRes.status === 'rejected') {
      setActivity([]);
      setActivityError(errorFrom(activityRes.reason));
    } else {
      const actData = activityRes.value;
      setActivity(Array.isArray(actData?.activity) ? actData.activity : []);
      setActivityTotal(Number(actData?.total) || 0);
      setActivityTotalPages(Number(actData?.totalPages) || 1);
    }

    if (healthRes.status === 'rejected') {
      setHealth({ status: 'unavailable', message: errorFrom(healthRes.reason) });
      setCallbackUrl('');
    } else {
      const hData = healthRes.value;
      setHealth({
        status: hData?.health || 'unavailable',
        message: hData?.message || 'Status indisponível.',
      });
      setCallbackUrl(hData?.callbackUrl || '');
    }

    if (shouldFetchMeta) {
      if (metaRes.status === 'rejected') {
        const message = errorFrom(metaRes.reason);
        metaCacheRef.current = { key: metaFilterKey, data: null, error: message };
        setMetaBilling(null);
        setMetaBillingError(message);
      } else {
        metaCacheRef.current = { key: metaFilterKey, data: metaRes.value, error: '' };
        setMetaBilling(metaRes.value);
        setMetaBillingError('');
      }
    } else {
      setMetaBilling(metaCacheRef.current.data);
      setMetaBillingError(metaCacheRef.current.error);
    }

    setLoading(false);
  }, [period, customStartDate, customEndDate, categoryFilter, typeFilter, statusFilter, activityPage, searchTerm, metaFilterKey]);

  useEffect(() => {
    const timer = setTimeout(() => {
      load(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const copyCallbackUrl = async () => {
    if (!callbackUrl) return;
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* O landlord pode selecionar e copiar manualmente. */ }
  };

  const summary = useMemo(() => analytics.reduce((result, row) => ({
    volume: result.volume + (Number(row.volume) || 0),
    cost: result.cost + (Number(row.cost) || 0),
  }), { volume: 0, cost: 0 }), [analytics]);

  const metaSupported = Boolean(metaBilling?.supported);

  const reconciledRows = useMemo(() => {
    const merged = new Map();

    analytics.forEach((row) => {
      const category = String(row.category || 'OUTROS').toUpperCase();
      const country = String(row.country || 'UNKNOWN').toUpperCase();
      const key = `${category}:${country}`;
      const current = merged.get(key) || {
        category,
        country,
        sgaVolume: 0,
        sgaCost: 0,
        metaVolume: 0,
        metaCost: 0,
      };
      current.sgaVolume += Number(row.volume) || 0;
      current.sgaCost += Number(row.cost) || 0;
      merged.set(key, current);
    });

    if (metaBilling?.supported && Array.isArray(metaBilling.rows)) {
      metaBilling.rows.forEach((row) => {
        const category = String(row.category || 'OUTROS').toUpperCase();
        const country = String(row.country || 'UNKNOWN').toUpperCase();
        const key = `${category}:${country}`;
        const current = merged.get(key) || {
          category,
          country,
          sgaVolume: 0,
          sgaCost: 0,
          metaVolume: 0,
          metaCost: 0,
        };
        current.metaVolume += Number(row.volume) || 0;
        current.metaCost += Number(row.cost) || 0;
        merged.set(key, current);
      });
    }

    return [...merged.values()].sort((a, b) => {
      if (b.metaCost !== a.metaCost) return b.metaCost - a.metaCost;
      if (b.sgaCost !== a.sgaCost) return b.sgaCost - a.sgaCost;
      return (b.metaVolume + b.sgaVolume) - (a.metaVolume + a.sgaVolume);
    });
  }, [analytics, metaBilling]);

  const estimatedFailures = activity.filter((item) => item.status === 'failed').length;
  const inProgress = activity.filter((item) => item.status === 'sending').length;
  const volumeDiff = metaSupported ? Number(metaBilling.totalVolume || 0) - summary.volume : 0;

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-[#e0e0e0] bg-[#ffffff] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#1d1d1f]">
              <CircleDollarSign size={18} className="text-[#0066cc]" /> Custos de mensagens
            </h2>
            <p className="mt-1 text-xs text-[#66666a]">
              Conciliação entre a estimativa local do SGA e a consulta oficial na Meta Cloud API.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Período de custos e logs"
              value={period}
              onChange={(event) => { setActivityPage(1); setPeriod(event.target.value); }}
              className="rounded-lg border border-[#d1d1d6] bg-[#f5f5f7] px-3 py-2 text-xs text-[#1d1d1f]"
            >
              <option value="today">Hoje</option>
              <option value="yesterday">Ontem</option>
              <option value="month">Este mês</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
              <option value="custom">Período personalizado</option>
            </select>
            <a
              href={metaBilling?.billingHubUrl || META_BILLING_HUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#bfdbfe] bg-[#eff6ff] px-3 py-2 text-xs font-semibold text-[#0066cc] transition hover:bg-[#dbeafe] hover:text-[#005ab4]"
            >
              Fatura / saldo Meta <ExternalLink size={13} />
            </a>
            {hasCustomFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d1d1d6] bg-[#ffffff] px-3 py-2 text-xs font-semibold text-[#4b4b4d] transition hover:bg-[#f5f5f7]"
              >
                <RotateCcw size={13} /> Limpar filtros
              </button>
            )}
            <button
              type="button"
              onClick={() => load(true)}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-[#d1d1d6] bg-[#ffffff] px-3 py-2 text-xs font-semibold text-[#1d1d1f] transition hover:bg-[#f5f5f7] disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin text-[#0066cc]' : 'text-[#4b4b4d]'} /> Atualizar
            </button>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-[#e0e0e0] bg-[#fafafc] p-3.5">
          <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#4b4b4d]">
            <Filter size={13} className="text-[#0066cc]" />
            <span>Filtro personalizado de custos e envios</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {period === 'custom' && (
              <>
                <div>
                  <label htmlFor="zernio-custom-start" className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#4b4b4d]">
                    <Calendar size={12} /> Data inicial
                  </label>
                  <input
                    id="zernio-custom-start"
                    type="date"
                    value={customStartDate}
                    max={customEndDate || undefined}
                    onChange={(event) => { setActivityPage(1); setCustomStartDate(event.target.value); }}
                    className="w-full rounded-lg border border-[#d1d1d6] bg-[#ffffff] px-3 py-2 text-xs text-[#1d1d1f]"
                  />
                </div>
                <div>
                  <label htmlFor="zernio-custom-end" className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#4b4b4d]">
                    <Calendar size={12} /> Data final
                  </label>
                  <input
                    id="zernio-custom-end"
                    type="date"
                    value={customEndDate}
                    min={customStartDate || undefined}
                    onChange={(event) => { setActivityPage(1); setCustomEndDate(event.target.value); }}
                    className="w-full rounded-lg border border-[#d1d1d6] bg-[#ffffff] px-3 py-2 text-xs text-[#1d1d1f]"
                  />
                </div>
              </>
            )}
            <div>
              <label htmlFor="zernio-category-filter" className="mb-1 block text-[11px] font-medium text-[#4b4b4d]">Categoria do template</label>
              <select
                id="zernio-category-filter"
                value={categoryFilter}
                onChange={(event) => { setActivityPage(1); setCategoryFilter(event.target.value); }}
                className="w-full rounded-lg border border-[#d1d1d6] bg-[#ffffff] px-3 py-2 text-xs text-[#1d1d1f]"
              >
                <option value="">Todas as categorias</option>
                <option value="MARKETING">Marketing</option>
                <option value="UTILITY">Utilidade (Utility)</option>
                <option value="AUTHENTICATION">Autenticação</option>
                <option value="UNKNOWN">Não identificada</option>
              </select>
            </div>
            <div>
              <label htmlFor="zernio-type-filter" className="mb-1 block text-[11px] font-medium text-[#4b4b4d]">Origem / tipo de envio</label>
              <select
                id="zernio-type-filter"
                value={typeFilter}
                onChange={(event) => { setActivityPage(1); setTypeFilter(event.target.value); }}
                className="w-full rounded-lg border border-[#d1d1d6] bg-[#ffffff] px-3 py-2 text-xs text-[#1d1d1f]"
              >
                <option value="">Todos os tipos</option>
                <option value="charge">Cobrança</option>
                <option value="scheduled">Agendamento</option>
                <option value="payment">Confirmação de pagamento</option>
                <option value="manual">Envio manual</option>
              </select>
            </div>
            <div>
              <label htmlFor="zernio-status-filter" className="mb-1 block text-[11px] font-medium text-[#4b4b4d]">Status nos logs</label>
              <select
                id="zernio-status-filter"
                value={statusFilter}
                onChange={(event) => { setActivityPage(1); setStatusFilter(event.target.value); }}
                className="w-full rounded-lg border border-[#d1d1d6] bg-[#ffffff] px-3 py-2 text-xs text-[#1d1d1f]"
              >
                <option value="">Todos os status</option>
                <option value="sent">Enviada</option>
                <option value="failed">Falhou</option>
                <option value="sending">Em andamento</option>
              </select>
            </div>
            <div className={period === 'custom' ? 'sm:col-span-2 lg:col-span-2' : ''}>
              <label htmlFor="zernio-recipient-search" className="mb-1 block text-[11px] font-medium text-[#4b4b4d]">Template, destinatário ou telefone</label>
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#66666a]" />
                <input
                  id="zernio-recipient-search"
                  type="search"
                  value={searchInput}
                  onChange={(event) => { setActivityPage(1); setSearchInput(event.target.value); }}
                  placeholder="Ex.: cobranca_pix, Carlos, 119..."
                  className="w-full rounded-lg border border-[#d1d1d6] bg-[#ffffff] py-2 pl-8 pr-3 text-xs text-[#1d1d1f] placeholder:text-[#7a7a7a]"
                />
              </div>
              {searchInput.trim().length > 0 && searchInput.trim().length < 2 && (
                <p className="mt-1 text-[11px] text-[#66666a]">Digite pelo menos 2 caracteres para filtrar.</p>
              )}
            </div>
          </div>
        </div>

        {metaBilling?.paymentAlert && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#fecaca] bg-[#fef2f2] p-3 text-xs text-[#991b1b]">
            <AlertCircle size={15} className="mt-0.5 shrink-0 text-[#b91c1c]" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[#7f1d1d]">
                {metaBilling.paymentAlert.titulo || 'Alerta de pagamento na Meta'}
                {metaBilling.paymentAlert.codigo ? ` (código ${metaBilling.paymentAlert.codigo})` : ''}
              </p>
              {metaBilling.paymentAlert.descricao && <p className="mt-0.5">{metaBilling.paymentAlert.descricao}</p>}
              {metaBilling.paymentAlert.detalhe && <p className="mt-1 text-[11px] text-[#b91c1c]">{metaBilling.paymentAlert.detalhe}</p>}
            </div>
          </div>
        )}

        {analyticsError ? (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3 text-xs text-[#92400e]">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <span>{analyticsError}</span>
          </div>
        ) : (
          <>
            <div className="mt-4 grid gap-3 lg:grid-cols-3">
              {/* Card 1: Consumo na Meta / Custo estimado SGA */}
              <div className="rounded-lg border border-[#bfdbfe] bg-[#eff6ff] p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#1d1d1f]">
                    {metaSupported ? `Consumo na Meta (${metaBilling.currency || 'USD'})` : 'Custo estimado SGA (BRL)'}
                  </p>
                  {metaSupported && (
                    <span className="rounded-full border border-[#bfdbfe] bg-[#ffffff] px-2 py-0.5 text-[10px] font-semibold text-[#0066cc]">
                      Bruto do período
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-[#1d1d1f]">
                  {loading
                    ? '—'
                    : metaSupported
                      ? formatCurrencyValue(metaBilling.totalCost, metaBilling.currency)
                      : formatCurrencyValue(summary.cost, 'BRL')}
                </p>
                {metaSupported ? (
                  <>
                    <p className="mt-1 text-xs font-medium text-[#4b4b4d]">
                      Estimativa local SGA: <span className="font-semibold text-[#1d1d1f]">{formatCurrencyValue(summary.cost, 'BRL')}</span>
                    </p>
                    <p className="mt-1 text-[11px] text-[#66666a]">
                      Gasto bruto de <span className="font-mono">pricing_analytics</span>; não desconta faturas já pagas no cartão.
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-[11px] text-[#66666a]">
                    Estimativa por categoria do template e país do destinatário.
                  </p>
                )}
              </div>

              {/* Card 2: Volume no período */}
              <div className="rounded-lg border border-[#e0e0e0] bg-[#f5f5f7] p-4">
                <p className="text-xs font-semibold text-[#1d1d1f]">Volume no período</p>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-[11px] text-[#66666a]">Envios SGA</p>
                    <p className="mt-0.5 text-xl font-bold tabular-nums text-[#1d1d1f]">
                      {loading ? '—' : summary.volume.toLocaleString('pt-BR')}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#66666a]">Vol. Meta</p>
                    <p className="mt-0.5 text-xl font-bold tabular-nums text-[#1d1d1f]">
                      {loading ? '—' : metaSupported ? Number(metaBilling.totalVolume || 0).toLocaleString('pt-BR') : '—'}
                    </p>
                  </div>
                </div>
                {metaSupported && (
                  <p className="mt-1.5 text-[11px] text-[#4b4b4d]">
                    <b>{Number(metaBilling.billableVolume || 0).toLocaleString('pt-BR')}</b> tarifadas ·{' '}
                    <b>{Number(metaBilling.freeVolume || 0).toLocaleString('pt-BR')}</b> gratuitas
                  </p>
                )}
                {hasSgaOnlyFilters ? (
                  <p className="mt-1.5 flex items-start gap-1 text-[11px] text-[#92400e]">
                    <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                    <span>Filtros exclusivos do SGA ativos (tipo, status ou busca); o total da Meta reflete todo o período e categoria.</span>
                  </p>
                ) : metaSupported && volumeDiff !== 0 ? (
                  <p className="mt-1.5 text-[11px] text-[#66666a]">
                    Diferença de <b>{volumeDiff > 0 ? `+${volumeDiff}` : volumeDiff}</b> envio(s) (envios externos na mesma WABA ou fuso UTC).
                  </p>
                ) : (
                  <p className="mt-1.5 text-[11px] text-[#66666a]">
                    Volume encontrado nos logs no período selecionado.
                  </p>
                )}
              </div>

              {/* Card 3: Conta & Faturamento Meta */}
              <div className="rounded-lg border border-[#e0e0e0] bg-[#fafafc] p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[#1d1d1f]">
                    <CreditCard size={14} className="text-[#0066cc]" /> Conta & Faturamento Meta
                  </p>
                </div>
                {metaBillingError ? (
                  <p className="mt-2 text-xs text-[#b91c1c]">{metaBillingError}</p>
                ) : metaSupported && Array.isArray(metaBilling.extendedCredits) && metaBilling.extendedCredits.length > 0 ? (
                  <div className="mt-2 space-y-2">
                    {metaBilling.extendedCredits.map((credit) => (
                      <div key={credit.id} className="rounded-md border border-[#e0e0e0] bg-[#ffffff] p-2.5 text-[11px] text-[#4b4b4d]">
                        <p className="font-semibold text-[#1d1d1f]">{credit.legalEntityName || 'Linha de crédito Meta'}</p>
                        <p className="mt-1">
                          Utilizado: <b className="text-[#1d1d1f]">{formatCurrencyValue(credit.balance?.amount, credit.balance?.currency || metaBilling.currency)}</b> ·{' '}
                          Disponível: <b className="text-[#1d1d1f]">{formatCurrencyValue(credit.creditAvailable?.amount, credit.creditAvailable?.currency || metaBilling.currency)}</b>
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2 space-y-1.5 text-xs text-[#4b4b4d]">
                    <p className="font-medium text-[#1d1d1f]">
                      {metaSupported
                        ? (metaBilling.wabaName ? `WABA: ${metaBilling.wabaName}` : 'Conta Meta conectada')
                        : (metaBilling?.message || 'Canal fora da Meta Cloud API.')}
                    </p>
                    <p className="text-[11px] text-[#66666a]">
                      O saldo devedor líquido de faturas pagas no cartão de crédito é consultado diretamente no Billing Hub da Meta.
                    </p>
                    <a
                      href={metaBilling?.billingHubUrl || META_BILLING_HUB_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0066cc] hover:text-[#005ab4] hover:underline"
                    >
                      Abrir Billing Hub da Meta <ExternalLink size={12} />
                    </a>
                  </div>
                )}
              </div>
            </div>

            {analyticsNotice && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3 text-xs text-[#92400e]">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span>{analyticsNotice}</span>
              </div>
            )}

            {reconciledRows.length > 0 && (
              <div className="mt-4 overflow-x-auto rounded-lg border border-[#e0e0e0] bg-[#ffffff]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f5f5f7] text-[#66666a]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Categoria</th>
                      <th className="px-3 py-2 font-semibold">País</th>
                      <th className="px-3 py-2 text-right font-semibold">Envios SGA</th>
                      <th className="px-3 py-2 text-right font-semibold">Est. SGA (BRL)</th>
                      <th className="px-3 py-2 text-right font-semibold">Vol. Meta</th>
                      <th className="px-3 py-2 text-right font-semibold">Consumo Meta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e0e0e0] bg-[#ffffff]">
                    {reconciledRows.map((row) => (
                      <tr key={`${row.category}-${row.country}`}>
                        <td className="px-3 py-2 font-medium text-[#1d1d1f]">{row.category}</td>
                        <td className="px-3 py-2 text-[#4b4b4d]">{row.country === 'UNKNOWN' ? 'Não identificado' : row.country}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-[#4b4b4d]">{row.sgaVolume.toLocaleString('pt-BR')}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-[#1d1d1f]">
                          {row.country === 'BR' ? formatCurrencyValue(row.sgaCost, 'BRL') : '—'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-[#4b4b4d]">
                          {metaSupported ? row.metaVolume.toLocaleString('pt-BR') : '—'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium text-[#1d1d1f]">
                          {metaSupported ? formatCurrencyValue(row.metaCost, metaBilling.currency) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
        <p className="mt-3 text-[11px] text-[#66666a]">
          Estimativa local por envio registrado no SGA; os valores oficiais da Meta refletem o consumo bruto apurado em{' '}
          <span className="font-mono">pricing_analytics</span> e o saldo líquido de cartão é consultado no Billing Hub.
        </p>
      </section>

      <section className="rounded-xl border border-[#e0e0e0] bg-[#ffffff] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#1d1d1f]">
              <Activity size={18} className="text-[#0066cc]" /> Operação e logs de envio
            </h2>
            <p className="mt-1 text-xs text-[#66666a]">Registros do período e filtros selecionados acima.</p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#66666a]">
            <span><b className="text-[#b91c1c]">{estimatedFailures}</b> falhas</span>
            <span><b className="text-[#92400e]">{inProgress}</b> em andamento</span>
            <span><Send size={13} className="inline" /> {activityTotal} registros</span>
          </div>
        </div>
        <div className={`mt-4 flex items-start gap-2 rounded-lg border p-3 text-xs ${health?.status === 'connected' ? 'border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46]' : 'border-[#fde68a] bg-[#fffbeb] text-[#92400e]'}`}>
          {health?.status === 'connected' ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertCircle size={15} className="mt-0.5 shrink-0" />}
          <span><b>Canal WhatsApp:</b> {loading ? 'consultando...' : health?.message || 'Status indisponível.'}</span>
        </div>
        {callbackUrl && (
          <div className="mt-3 rounded-lg border border-[#e0e0e0] bg-[#f5f5f7] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#1d1d1f]">URL de callback entre a Meta e o SGA</p>
              <button
                type="button"
                onClick={copyCallbackUrl}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d1d1d6] bg-[#ffffff] px-2.5 py-1.5 text-[11px] font-semibold text-[#4b4b4d] hover:bg-[#fafafc]"
              >
                {copied ? <CheckCircle2 size={13} className="text-[#047857]" /> : <Copy size={13} />}
                {copied ? 'Copiada' : 'Copiar'}
              </button>
            </div>
            <p className="mt-2 break-all font-mono text-[11px] text-[#4b4b4d]">{callbackUrl}</p>
            <p className="mt-2 text-[11px] text-[#66666a]">
              Endereço que a Meta chama para entregar mensagens recebidas e o status de cada envio. É o mesmo valor a usar em
              <span className="font-mono"> Webhooks</span> no painel do App da Meta.
            </p>
          </div>
        )}
        {activityError ? (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#fecaca] bg-[#fef2f2] p-3 text-xs text-[#b91c1c]">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <span>{activityError}</span>
          </div>
        ) : loading ? (
          <div className="flex justify-center py-10"><Loader2 size={22} className="animate-spin text-[#0066cc]" /></div>
        ) : activity.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-[#d1d1d6] p-8 text-center text-sm text-[#66666a]">
            Nenhum envio registrado para os filtros selecionados.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[#e0e0e0] bg-[#ffffff]">
            {activity.map((item) => {
              const presentation = statusPresentation[item.status] || statusPresentation.sending;
              const StatusIcon = presentation.icon;
              const delivery = item.metaStatus ? deliveryPresentation[item.metaStatus] : null;
              return (
                <article key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#1d1d1f]">{item.label}</p>
                    <p className="mt-1 text-[11px] text-[#66666a]">
                      {({ charge: 'Cobrança', scheduled: 'Agendamento', payment: 'Confirmação', manual: 'Envio manual' })[item.type] || 'Mensagem'} · {formatDate(item.occurredAt)}{item.category ? ` · ${item.category}` : ''}
                    </p>
                    <p className="mt-1 text-xs text-[#4b4b4d]">
                      Destinatário: <b className="text-[#1d1d1f]">{item.recipientName}</b>{item.recipientPhone ? ` · ${item.recipientPhone}` : ''}
                    </p>
                    {item.error && <p className="mt-1 break-words text-xs text-[#b91c1c]">{item.error}</p>}
                    {item.messageId && <p className="mt-1 truncate font-mono text-[10px] text-[#66666a]">ID: {item.messageId}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold ${presentation.tone}`}>
                      <StatusIcon size={12} />{presentation.label}
                    </span>
                    {delivery && (
                      <span className={`inline-flex items-center rounded-full border px-2 py-1 text-[10px] font-semibold ${delivery.tone}`}>
                        {delivery.label}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {!activityError && !loading && activityTotalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-[#e0e0e0] pt-3">
            <span className="text-xs text-[#66666a]">Página {activityPage} de {activityTotalPages}</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setActivityPage((page) => Math.max(1, page - 1))}
                disabled={activityPage <= 1 || loading}
                className="inline-flex items-center gap-1 rounded-lg border border-[#d1d1d6] bg-[#ffffff] px-3 py-2 text-xs text-[#4b4b4d] hover:bg-[#f5f5f7] disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                onClick={() => setActivityPage((page) => Math.min(activityTotalPages, page + 1))}
                disabled={activityPage >= activityTotalPages || loading}
                className="inline-flex items-center gap-1 rounded-lg border border-[#d1d1d6] bg-[#ffffff] px-3 py-2 text-xs text-[#4b4b4d] hover:bg-[#f5f5f7] disabled:opacity-40"
              >
                Próxima
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
