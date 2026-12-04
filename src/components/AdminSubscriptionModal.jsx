import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { CreditCard, Loader2, X } from 'lucide-react';
import { assinaturaService } from '../services/assinatura';
import { FIELD_LIMITS, adminSubscriptionSchema, validateWithZod } from '../utils/formSchemas';
import { CharCounter } from './ui/Input';

const STATUS_OPTIONS = [
  { value: 'ativa', label: 'Ativa' },
  { value: 'trial', label: 'Período de Teste (Trial)' },
  { value: 'aviso', label: 'Em Aviso (Vencida)' },
  { value: 'suspensa', label: 'Suspensa (Bloqueada)' },
  { value: 'pendente_ativacao', label: 'Aguardando 1º Pagamento' },
  { value: 'cortesia', label: 'Cortesia (Isenta)' },
  { value: 'cancelada', label: 'Cancelada' },
];

function defaultNextMonthBrt() {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return d.toISOString().slice(0, 10);
}

export default function AdminSubscriptionModal({ isOpen, onClose, onSuccess, user }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    status: 'ativa',
    proximo_vencimento: defaultNextMonthBrt(),
    valor_mensal: '',
    observacoes: '',
  });

  useEffect(() => {
    if (!user || !isOpen) return;
    const sub = user.subscription;
    setForm({
      status: sub?.raw_status || 'ativa',
      proximo_vencimento: sub?.proximo_vencimento || defaultNextMonthBrt(),
      valor_mensal: sub?.valor_mensal !== undefined ? String(sub.valor_mensal) : '',
      observacoes: sub?.observacoes || '',
    });
  }, [user, isOpen]);

  if (!isOpen || !user) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      status: form.status,
      proximo_vencimento: form.proximo_vencimento,
      observacoes: form.observacoes.trim() || null,
    };
    if (form.valor_mensal !== '' && Number(form.valor_mensal) >= 0) {
      payload.valor_mensal = Number(form.valor_mensal);
    }

    const check = validateWithZod(adminSubscriptionSchema, payload);
    if (!check.success) {
      toast.error(check.firstError);
      return;
    }

    setSaving(true);
    try {

      await assinaturaService.updateAdminUserSubscription(user.id, payload);
      toast.success('Assinatura atualizada!');
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error.message || 'Erro ao atualizar assinatura.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-card p-6">
        <div className="mb-4 flex items-center justify-between border-b border-slate-700 pb-3">
          <div className="flex items-center gap-2">
            <CreditCard size={18} className="text-[#0066cc]" />
            <h3 className="text-base font-semibold text-white">Gerenciar Assinatura</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800">
            <X size={18} />
          </button>
        </div>

        <p className="mb-4 text-xs text-slate-500">
          Conta: <strong className="text-[#1d1d1f]">{user.nome_completo || user.email}</strong> ({user.email})
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-slate-500">Status da assinatura</label>
            <select
              className="w-full rounded-lg border border-slate-600 bg-input px-3 py-2 text-sm text-white outline-none focus:border-accent"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-500">Próximo vencimento</label>
              <input
                type="date"
                required
                className="w-full rounded-lg border border-slate-600 bg-input px-3 py-2 text-sm text-white outline-none focus:border-accent"
                value={form.proximo_vencimento}
                onChange={(e) => setForm({ ...form, proximo_vencimento: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Valor mensal (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="Padrão do plano"
                className="w-full rounded-lg border border-slate-600 bg-input px-3 py-2 text-sm text-white outline-none focus:border-accent"
                value={form.valor_mensal}
                onChange={(e) => setForm({ ...form, valor_mensal: e.target.value })}
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="block text-xs text-slate-500">Observações internas</label>
              <CharCounter value={form.observacoes} max={FIELD_LIMITS.assinaturaObservacoes} />
            </div>
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.assinaturaObservacoes}
              className="w-full rounded-lg border border-slate-600 bg-input px-3 py-2 text-sm text-white outline-none focus:border-accent"
              value={form.observacoes}
              onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-600 px-4 py-2 text-sm text-white hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving && <Loader2 className="animate-spin" size={14} />}
              Salvar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
