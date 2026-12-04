import React, { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { usuariosService } from '../services/usuarios';
import {
  ShieldAlert, Users, Plus, Edit,
  Search, Loader2, Key, UserCheck,
  UserX, Mail, Trash2, CreditCard
} from 'lucide-react';
import { toast } from 'react-toastify';
import UserModal from '../components/UserModal';
import AdminSaasPanel from '../components/AdminSaasPanel';
import AdminSubscriptionModal from '../components/AdminSubscriptionModal';

const SUB_BADGE = {
  ativa: { label: 'Ativa', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  trial: { label: 'Trial', cls: 'bg-blue-50 text-[#0066cc] border-blue-200' },
  aviso: { label: 'Aviso', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  suspensa: { label: 'Suspensa', cls: 'bg-red-50 text-red-700 border-red-200' },
  pendente_ativacao: { label: 'Aguard. 1º pgto', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  cortesia: { label: 'Cortesia', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  cancelada: { label: 'Cancelada', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const Admin = () => {
  const { profile } = useAuth();
  const { confirm } = useConfirm();
  const [activeTab, setActiveTab] = useState('usuarios');
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [subModalUser, setSubModalUser] = useState(null);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const data = await usuariosService.list();
      setUsers(data || []);
    } catch (error) {
      toast.error("Erro ao carregar usuários");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (profile?.role === 'admin') fetchUsers();
  }, [profile]);

  const toggleUserStatus = async (id, currentStatus) => {
    try {
      await usuariosService.toggleStatus(id, currentStatus);
      toast.success("Status atualizado!");
      fetchUsers();
    } catch (error) {
      toast.error(error.message || "Erro ao atualizar status");
    }
  };

  const deleteUser = async (id, nome) => {
    const ok = await confirm({
      title: 'Excluir usuário',
      message: `Deseja realmente excluir o usuário "${nome}"?\n\nEsta ação é irreversível e apagará os dados vinculados a esta conta, incluindo contratos, locatários, veículos e cobranças.`,
      confirmLabel: 'Excluir usuário',
    });
    if (!ok) return;

    try {
      setLoading(true);
      await usuariosService.deleteUser(id);
      toast.success("Usuário e todos os dados vinculados foram removidos!");
      fetchUsers();
    } catch (error) {
      console.error("Erro ao deletar:", error);
      toast.error(error.message || "Erro ao processar exclusão");
    } finally {
      setLoading(false);
    }
  };

  const filteredUsers = users.filter(u => 
    u.nome_completo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    u.email.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (profile?.role !== 'admin') {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center">
        <ShieldAlert className="text-red-500 mb-4" size={48} />
        <h2 className="text-xl font-bold text-white">Acesso Negado</h2>
        <p className="text-slate-500">Apenas Super Administradores podem acessar esta área.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-amber-500/10 rounded-xl text-amber-500">
            <ShieldAlert size={28} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Painel Administrativo</h1>
            <p className="text-slate-400 text-sm">Controle de acessos e permissões do sistema.</p>
          </div>
        </div>
        {activeTab === 'usuarios' && (
          <button
            onClick={() => { setSelectedUser(null); setIsModalOpen(true); }}
            className="bg-accent hover:bg-indigo-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 font-bold transition-all shadow-lg shadow-indigo-500/20"
          >
            <Plus size={20} /> Novo Usuário
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-700 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('usuarios')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === 'usuarios' ? 'bg-blue-600 text-white' : 'bg-card border border-slate-700 text-slate-400 hover:text-[#1d1d1f]'
          }`}
        >
          <Users size={16} /> Usuários & Assinaturas
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('saas')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === 'saas' ? 'bg-blue-600 text-white' : 'bg-card border border-slate-700 text-slate-400 hover:text-[#1d1d1f]'
          }`}
        >
          <CreditCard size={16} /> Plano, MP & Portal
        </button>
      </div>

      {activeTab === 'saas' ? (
        <AdminSaasPanel />
      ) : (
      <div className="bg-card rounded-xl border border-slate-700 shadow-lg overflow-hidden">
        <div className="p-4 border-b border-slate-700 flex flex-wrap gap-4 items-center justify-between">
          <div className="relative max-w-md w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
            <input
              type="text"
              placeholder="Buscar por nome ou e-mail..."
              className="w-full bg-input border border-slate-600 rounded-lg pl-10 pr-4 py-2 text-white focus:border-accent outline-none text-sm"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 font-bold uppercase tracking-widest">
            <Users size={14} /> {users.length} Usuários Cadastrados
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-20 flex justify-center"><Loader2 className="animate-spin text-accent" size={40} /></div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-900/50">
                <tr>
                  <th className="p-4 text-slate-400 font-bold text-xs uppercase tracking-widest">Usuário</th>
                  <th className="p-4 text-slate-400 font-bold text-xs uppercase tracking-widest">Cargo</th>
                  <th className="p-4 text-slate-400 font-bold text-xs uppercase tracking-widest">Assinatura</th>
                  <th className="p-4 text-slate-400 font-bold text-xs uppercase tracking-widest">Status</th>
                  <th className="p-4 text-slate-400 font-bold text-xs uppercase tracking-widest text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700">
                {filteredUsers.map(u => {
                  const isSelf = u.id === profile?.id;
                  return (
                  <tr key={u.id} className="hover:bg-slate-800/50 transition-colors group">
                    <td className="p-4">
                      <div className="font-bold text-white">
                        {u.nome_completo || 'Sem Nome'}
                        {isSelf && (
                          <span className="ml-2 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-300">
                            Você
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-1">
                        <Mail size={12} /> {u.email}
                      </div>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-1 rounded text-[10px] font-black uppercase tracking-tighter ${
                        u.role === 'super_admin' ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20' :
                        u.role === 'admin' ? 'bg-indigo-500/10 text-indigo-500 border border-indigo-500/20' :
                        'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}>
                        {u.role.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="p-4">
                      {u.role === 'admin' ? (
                        <span className="text-xs text-slate-500">—</span>
                      ) : u.subscription ? (
                        <div className="space-y-0.5">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${(SUB_BADGE[u.subscription.status] || SUB_BADGE.ativa).cls}`}>
                            {(SUB_BADGE[u.subscription.status] || SUB_BADGE.ativa).label}
                            {u.subscription.in_warning ? ` (${u.subscription.dias_atraso}/${u.subscription.dias_aviso}d)` : ''}
                          </span>
                          <div className="text-[11px] text-slate-500">
                            Venc: {u.subscription.proximo_vencimento?.split('-').reverse().join('/')}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500">Sem plano</span>
                      )}
                    </td>
                    <td className="p-4">
                      <button 
                        onClick={() => !isSelf && toggleUserStatus(u.id, u.ativo)}
                        disabled={isSelf}
                        title={isSelf ? 'Você não pode desativar sua própria conta' : undefined}
                        className={`flex items-center gap-1.5 text-xs font-bold transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                          u.ativo ? 'text-emerald-500 hover:text-emerald-400' : 'text-red-500 hover:text-red-400'
                        }`}
                      >
                        {u.ativo ? <UserCheck size={16} /> : <UserX size={16} />}
                        {u.ativo ? 'Ativo' : 'Inativo'}
                      </button>
                    </td>
                    <td className="p-4 text-right space-x-2">
                      {u.role !== 'admin' && (
                        <button
                          onClick={() => setSubModalUser(u)}
                          className="p-2 text-[#0066cc] hover:bg-blue-50 rounded-lg transition-colors"
                          title="Gerenciar Assinatura"
                        >
                          <CreditCard size={18} />
                        </button>
                      )}

                      <button 
                        onClick={() => { setSelectedUser(u); setIsModalOpen(true); }}
                        className="p-2 text-indigo-400 hover:bg-indigo-400/10 rounded-lg transition-colors"
                        title="Editar Perfil"
                      >
                        <Edit size={18} />
                      </button>

                      {!isSelf && (
                        <button 
                          onClick={() => deleteUser(u.id, u.nome_completo)}
                          className="p-2 text-red-400 hover:bg-red-400/10 rounded-lg transition-colors"
                          title="Excluir Usuário"
                        >
                          <Trash2 size={18} />
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
      )}

      <UserModal 
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchUsers}
        userToEdit={selectedUser}
      />

      <AdminSubscriptionModal
        isOpen={Boolean(subModalUser)}
        onClose={() => setSubModalUser(null)}
        onSuccess={fetchUsers}
        user={subModalUser}
      />
    </div>
  );
};

export default Admin;
