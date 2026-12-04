import React, { useState, useEffect } from 'react';
import { X, Loader2, User, Key, Shield, Smartphone, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getSegmentPresetList } from '../utils/segmentConfig';
import { usuariosService } from '../services/usuarios';
import { toast } from 'react-toastify';
import {
  FIELD_LIMITS,
  adminUserCreateSchema,
  adminUserUpdateSchema,
  validateWithZod,
} from '../utils/formSchemas';
import { formatWhatsAppToAPI } from '../utils/formatters';

const UserModal = ({ isOpen, onClose, onSuccess, userToEdit = null }) => {
  const { profile } = useAuth();
  const isSelf = Boolean(userToEdit?.id && profile?.id && userToEdit.id === profile.id);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    nome_completo: '',
    email: '',
    whatsapp: '',
    role: 'locador',
    segmento: 'geral',
    ativo: true,
    password: ''
  });

  useEffect(() => {
    setShowPassword(false);
    if (userToEdit) {
      setFormData({
        nome_completo: userToEdit.nome_completo || '',
        email: userToEdit.email || '',
        whatsapp: userToEdit.whatsapp || '',
        role: userToEdit.role || 'locador',
        segmento: userToEdit.segmento || 'geral',
        ativo: Boolean(userToEdit.ativo),
        password: ''
      });
    } else {
      setFormData({ 
        nome_completo: '', 
        email: '', 
        whatsapp: '', 
        role: 'locador', 
        segmento: 'geral',
        ativo: true, 
        password: ''
      });
    }
  }, [userToEdit, isOpen]);

  const handleWhatsAppBlur = () => {
    const formatted = formatWhatsAppToAPI(formData.whatsapp);
    setFormData(prev => ({ ...prev, whatsapp: formatted }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanWhatsApp = formatWhatsAppToAPI(formData.whatsapp);
    const schema = userToEdit?.id ? adminUserUpdateSchema : adminUserCreateSchema;
    const check = validateWithZod(schema, {
      ...formData,
      whatsapp: cleanWhatsApp,
    });
    if (!check.success) {
      toast.error(check.firstError);
      return;
    }

    setLoading(true);
    try {
      if (userToEdit?.id) {
        await usuariosService.adminUpdate(userToEdit.id, {
          nome_completo: formData.nome_completo,
          whatsapp: cleanWhatsApp,
          role: formData.role,
          segmento: formData.segmento,
          ativo: Boolean(formData.ativo),
        });
        toast.success("Perfil atualizado!");
      } else {
        await usuariosService.createUserAdmin(formData, cleanWhatsApp);
        toast.success('Acesso criado com sucesso!');
      }

      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error.message || "Erro na operação");
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-card w-full max-w-md rounded-xl border border-slate-700 shadow-2xl overflow-hidden animate-in zoom-in duration-200">
        <div className="flex items-center justify-between p-6 border-b border-slate-700">
          <h3 className="text-xl font-bold text-white flex items-center gap-2">
            <User className="text-accent" size={20} />
            {userToEdit ? 'Editar Usuário' : 'Novo Usuário'}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
            <X size={24} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Nome Completo</label>
            <input
              required
              maxLength={FIELD_LIMITS.nomeCompleto}
              className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2 text-white focus:border-accent outline-none"
              value={formData.nome_completo}
              onChange={e => setFormData({...formData, nome_completo: e.target.value})}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">E-mail</label>
              <input
                type="email"
                required
                maxLength={FIELD_LIMITS.email}
                disabled={!!userToEdit}
                className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2 text-white focus:border-accent outline-none disabled:opacity-50 font-mono text-sm"
                value={formData.email}
                onChange={e => setFormData({...formData, email: e.target.value})}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1 flex items-center gap-1">
                <Smartphone size={12} /> WhatsApp
              </label>
              <input
                placeholder="DDD + Número"
                maxLength={FIELD_LIMITS.whatsappMasked}
                className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2 text-white focus:border-accent outline-none font-mono text-sm"
                value={formData.whatsapp}
                onChange={e => setFormData({...formData, whatsapp: e.target.value})}
                onBlur={handleWhatsAppBlur}
              />
            </div>
          </div>

          {!userToEdit && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3">
              <label className="mb-1 flex items-center gap-1 text-xs font-bold uppercase text-[#0066cc]">
                <Key size={12} /> Senha de Acesso
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required={!userToEdit}
                  minLength={FIELD_LIMITS.passwordMin}
                  maxLength={FIELD_LIMITS.passwordMax}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full rounded-lg border border-slate-600 bg-white py-2 pl-4 pr-10 font-mono text-sm text-[#1d1d1f] outline-none focus:border-accent"
                  value={formData.password}
                  onChange={e => setFormData({...formData, password: e.target.value})}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#66666a] hover:bg-black/5 hover:text-[#1d1d1f]"
                  aria-label={showPassword ? 'Ocultar senha' : 'Visualizar senha'}
                  title={showPassword ? 'Ocultar senha' : 'Visualizar senha'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Tipo de Usuário</label>
            <select
              disabled={isSelf}
              className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2 text-white focus:border-accent outline-none disabled:opacity-50 disabled:cursor-not-allowed"
              value={formData.role}
              onChange={e => setFormData({...formData, role: e.target.value})}
            >
              {userToEdit?.role === 'locatario' && (
                <option value="locatario" disabled>Cliente / Final (Legado)</option>
              )}
              <option value="locador">Operador / Empresa (Locador)</option>
              <option value="admin">Administrador do Sistema</option>
            </select>
            {isSelf && (
              <p className="mt-1 text-[11px] text-slate-500">Você não pode alterar o seu próprio tipo de usuário.</p>
            )}
          </div>

          {formData.role === 'locador' && (
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Segmento de Atuação</label>
              <select
                className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2 text-white focus:border-accent outline-none"
                value={formData.segmento}
                onChange={e => setFormData({ ...formData, segmento: e.target.value })}
              >
                {getSegmentPresetList().map((preset) => (
                  <option key={preset.id} value={preset.id}>{preset.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            <input
              type="checkbox"
              id="user-active"
              disabled={isSelf}
              className="w-4 h-4 rounded bg-input border-slate-600 text-accent focus:ring-accent cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              checked={formData.ativo}
              onChange={e => setFormData({...formData, ativo: e.target.checked})}
            />
            <label htmlFor="user-active" className={`text-sm text-slate-300 font-medium ${isSelf ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
              Conta Ativa{isSelf ? ' (não é possível desativar a própria conta)' : ''}
            </label>
          </div>

          <div className="flex justify-end gap-3 mt-8">
            <button type="button" onClick={onClose} className="px-4 py-2 text-slate-400 hover:text-[#1d1d1f]">Cancelar</button>
            <button
              type="submit"
              disabled={loading}
              className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg font-bold flex items-center gap-2 disabled:opacity-50 transition-all"
            >
              {loading ? <Loader2 className="animate-spin" size={18} /> : <Shield size={18}/>}
              {userToEdit ? 'Salvar Perfil' : 'Criar Acesso'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default UserModal;
