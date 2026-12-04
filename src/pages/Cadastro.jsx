import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
  Zap,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { assinaturaService } from '../services/assinatura';
import { FIELD_LIMITS, publicSignupSchema, validateWithZod } from '../utils/formSchemas';
import { formatWhatsAppToAPI } from '../utils/formatters';
import { getSegmentPresetList } from '../utils/segmentConfig';

const formatBrl = (value) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0));

export default function Cadastro() {
  const navigate = useNavigate();
  const { user, setSession } = useAuth();
  const segments = getSegmentPresetList();

  const [plan, setPlan] = useState(null);
  const [mpConfigured, setMpConfigured] = useState(false);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  const [form, setForm] = useState({
    nome_completo: '',
    empresa_nome: '',
    whatsapp: '',
    email: '',
    segmento: 'geral',
    password: '',
    confirm_password: '',
  });

  useEffect(() => {
    if (user) {
      navigate(user.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    let active = true;
    assinaturaService
      .getPublicPlan()
      .then((res) => {
        if (!active) return;
        setPlan(res?.plan || null);
        setMpConfigured(Boolean(res?.mp_configured));
      })
      .catch(() => {
        if (active) setPlan(null);
      })
      .finally(() => {
        if (active) setLoadingPlan(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFieldErrors({});

    const whatsappDigits = formatWhatsAppToAPI(form.whatsapp);
    const check = validateWithZod(publicSignupSchema, {
      ...form,
      whatsapp: whatsappDigits,
    });
    if (!check.success) {
      setFieldErrors(check.fieldErrors);
      toast.error(check.firstError);
      return;
    }

    setSubmitting(true);
    try {
      const result = await assinaturaService.publicSignup({
        nome_completo: form.nome_completo.trim(),
        empresa_nome: form.empresa_nome.trim() || null,
        whatsapp: whatsappDigits,
        email: form.email.trim(),
        segmento: form.segmento,
        password: form.password,
      });

      setSession(result?.token, result?.user);

      if (result?.checkout_url) {
        toast.success('Conta criada! Redirecionando para o pagamento no Mercado Pago...');
        window.location.href = result.checkout_url;
        return;
      }

      if (result?.user?.subscription?.blocked) {
        toast.info('Conta criada! Conclua o pagamento na tela de assinatura para liberar o acesso.');
        navigate('/assinatura', { replace: true });
        return;
      }

      toast.success('Conta criada com sucesso! Bem-vindo ao Painel SGA.');
      navigate('/dashboard', { replace: true });
    } catch (error) {
      toast.error(error.message || 'Não foi possível criar a sua conta.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f]">
      <header className="border-b border-black/10 bg-white/85 backdrop-blur-xl">
        <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0066cc] text-white">
              <Zap size={16} />
            </span>
            Painel SGA
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-[#66666a] sm:inline">Já possui conta?</span>
            <Link
              to="/login"
              className="rounded-full border border-[#0066cc] px-4 py-1.5 font-medium text-[#0066cc] transition hover:bg-blue-50"
            >
              Entrar
            </Link>
          </div>
        </nav>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-5 lg:py-14">
        {/* Card do Plano */}
        <section className="lg:col-span-2">
          <div className="rounded-[18px] border border-black/10 bg-white p-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#0066cc]">
              <CreditCard size={13} /> Assinatura Mensal
            </span>

            {loadingPlan ? (
              <div className="flex justify-center py-12">
                <Loader2 className="animate-spin text-[#0066cc]" size={28} />
              </div>
            ) : !plan ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                O auto-cadastro está temporariamente indisponível. Entre em contato com o suporte.
              </div>
            ) : (
              <>
                <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[#1d1d1f]">
                  {plan.nome}
                </h1>
                {plan.descricao && (
                  <p className="mt-2 text-sm leading-6 text-[#66666a]">{plan.descricao}</p>
                )}

                <div className="mt-6 border-y border-black/10 py-5">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-4xl font-semibold tracking-tight text-[#1d1d1f]">
                      {formatBrl(plan.valor_mensal)}
                    </span>
                    <span className="text-sm text-[#66666a]">/mês</span>
                  </div>
                  {plan.dias_trial > 0 ? (
                    <p className="mt-2 text-sm font-medium text-emerald-700">
                      {plan.dias_trial} dias grátis para testar antes da primeira cobrança.
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-[#66666a]">
                      Ativação imediata após pagamento via PIX ou Cartão.
                    </p>
                  )}
                </div>

                <ul className="mt-5 space-y-2.5 text-sm text-[#333333]">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#0066cc]" />
                    <span>Checkout seguro pelo Mercado Pago (<strong>PIX ou Cartão de Crédito</strong>)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#0066cc]" />
                    <span>Clientes, ativos, contratos recorrentes e triagem online</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#0066cc]" />
                    <span>Cobrança automática via PIX e lembretes pelo WhatsApp</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#0066cc]" />
                    <span>
                      Após o vencimento, você conta com <strong>{plan.dias_aviso} dias de aviso</strong> antes de qualquer suspensão
                    </span>
                  </li>
                </ul>

                {!mpConfigured && plan.dias_trial === 0 && (
                  <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    O checkout online do Mercado Pago ainda não foi habilitado pelo administrador. Você poderá concluir a ativação após criar sua conta.
                  </p>
                )}
              </>
            )}
          </div>
        </section>

        {/* Formulário de Cadastro */}
        <section className="lg:col-span-3">
          <div className="rounded-[18px] border border-black/10 bg-white p-6 sm:p-8">
            <h2 className="text-xl font-semibold tracking-tight text-[#1d1d1f]">
              Crie sua conta de locador
            </h2>
            <p className="mt-1 text-sm text-[#66666a]">
              Preencha os dados do seu negócio para começar agora mesmo.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cad-nome" className="mb-1 block text-xs font-medium text-[#555559]">
                    Seu nome completo *
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7a7a7a]" size={16} />
                    <input
                      id="cad-nome"
                      type="text"
                      required
                      minLength={2}
                      maxLength={FIELD_LIMITS.nomeCompleto}
                      placeholder="Ex: João da Silva"
                      className={`min-h-11 w-full rounded-lg border bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-[#0066cc]/15 ${fieldErrors.nome_completo ? 'border-red-500' : 'border-[#e0e0e0]'}`}
                      value={form.nome_completo}
                      onChange={(e) => setForm({ ...form, nome_completo: e.target.value })}
                    />
                  </div>
                  {fieldErrors.nome_completo && <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.nome_completo}</p>}
                </div>

                <div>
                  <label htmlFor="cad-empresa" className="mb-1 block text-xs font-medium text-[#555559]">
                    Nome da empresa / operação
                  </label>
                  <div className="relative">
                    <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7a7a7a]" size={16} />
                    <input
                      id="cad-empresa"
                      type="text"
                      maxLength={FIELD_LIMITS.empresaNome}
                      placeholder="Ex: Locadora Prime"
                      className={`min-h-11 w-full rounded-lg border bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-[#0066cc]/15 ${fieldErrors.empresa_nome ? 'border-red-500' : 'border-[#e0e0e0]'}`}
                      value={form.empresa_nome}
                      onChange={(e) => setForm({ ...form, empresa_nome: e.target.value })}
                    />
                  </div>
                  {fieldErrors.empresa_nome && <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.empresa_nome}</p>}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cad-email" className="mb-1 block text-xs font-medium text-[#555559]">
                    E-mail de acesso *
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7a7a7a]" size={16} />
                    <input
                      id="cad-email"
                      type="email"
                      required
                      maxLength={FIELD_LIMITS.email}
                      autoComplete="email"
                      placeholder="voce@empresa.com"
                      className={`min-h-11 w-full rounded-lg border bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-[#0066cc]/15 ${fieldErrors.email ? 'border-red-500' : 'border-[#e0e0e0]'}`}
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                    />
                  </div>
                  {fieldErrors.email && <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.email}</p>}
                </div>

                <div>
                  <label htmlFor="cad-whatsapp" className="mb-1 block text-xs font-medium text-[#555559]">
                    WhatsApp com DDD *
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7a7a7a]" size={16} />
                    <input
                      id="cad-whatsapp"
                      type="tel"
                      required
                      maxLength={FIELD_LIMITS.whatsappMasked}
                      placeholder="(11) 99999-9999"
                      className={`min-h-11 w-full rounded-lg border bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-[#0066cc]/15 ${fieldErrors.whatsapp ? 'border-red-500' : 'border-[#e0e0e0]'}`}
                      value={form.whatsapp}
                      onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                    />
                  </div>
                  {fieldErrors.whatsapp && <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.whatsapp}</p>}
                </div>
              </div>

              <div>
                <label htmlFor="cad-segmento" className="mb-1 block text-xs font-medium text-[#555559]">
                  Segmento principal do negócio
                </label>
                <select
                  id="cad-segmento"
                  className="min-h-11 w-full rounded-lg border border-[#e0e0e0] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-[#0066cc]/15"
                  value={form.segmento}
                  onChange={(e) => setForm({ ...form, segmento: e.target.value })}
                >
                  {segments.map((seg) => (
                    <option key={seg.id} value={seg.id}>
                      {seg.name} — {seg.description}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cad-senha" className="mb-1 block text-xs font-medium text-[#555559]">
                    Senha (mínimo 6 caracteres) *
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7a7a7a]" size={16} />
                    <input
                      id="cad-senha"
                      type="password"
                      required
                      minLength={FIELD_LIMITS.passwordMin}
                      maxLength={FIELD_LIMITS.passwordMax}
                      autoComplete="new-password"
                      placeholder="••••••"
                      className={`min-h-11 w-full rounded-lg border bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-[#0066cc]/15 ${fieldErrors.password ? 'border-red-500' : 'border-[#e0e0e0]'}`}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                    />
                  </div>
                  {fieldErrors.password && <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.password}</p>}
                </div>

                <div>
                  <label htmlFor="cad-confirmar" className="mb-1 block text-xs font-medium text-[#555559]">
                    Confirmar senha *
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7a7a7a]" size={16} />
                    <input
                      id="cad-confirmar"
                      type="password"
                      required
                      minLength={FIELD_LIMITS.passwordMin}
                      maxLength={FIELD_LIMITS.passwordMax}
                      autoComplete="new-password"
                      placeholder="••••••"
                      className={`min-h-11 w-full rounded-lg border bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-[#0066cc]/15 ${fieldErrors.confirm_password ? 'border-red-500' : 'border-[#e0e0e0]'}`}
                      value={form.confirm_password}
                      onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                    />
                  </div>
                  {fieldErrors.confirm_password && <p className="mt-1 text-xs font-medium text-red-700">{fieldErrors.confirm_password}</p>}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !plan}
                className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#0066cc] px-6 py-3 text-base font-medium text-white transition hover:bg-[#005ab4] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="animate-spin" size={20} />
                ) : (
                  <>
                    {plan?.dias_trial > 0
                      ? `Começar ${plan.dias_trial} dias grátis`
                      : 'Criar conta e ir para pagamento'}
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
