import { api } from './api';

export const assinaturaService = {
  getPublicPlan: () => api.get('/public/plano', { skipAuthRedirect: true }),

  publicSignup: (payload) => api.post('/public/cadastro', payload, { skipAuthRedirect: true }),

  getMySubscription: () => api.get('/assinatura'),

  createCheckout: (faturaId) => api.post('/assinatura/checkout', faturaId ? { faturaId } : {}),

  verifyPayment: (faturaId) => api.post('/assinatura/verificar', faturaId ? { faturaId } : {}),

  // Admin SaaS
  getAdminSaasSummary: () => api.get('/admin/saas/resumo'),

  updateAdminPlan: (payload) => api.put('/admin/saas/plano', payload),

  updateAdminMpConfig: (payload) => api.put('/admin/saas/mercadopago', payload),

  updateAdminUserSubscription: (userId, payload) =>
    api.post(`/admin/saas/assinaturas/${userId}`, payload),

  confirmAdminInvoice: (faturaId) => api.post(`/admin/saas/faturas/${faturaId}/confirmar`, {}),

  toggleTenantPortal: (enabled) => api.put('/admin/saas/portal-locatario', { enabled }),

  getTenantPortal: (token) =>
    api.get(`/public/portal/${encodeURIComponent(token)}`, { skipAuthRedirect: true }),

  generateSecondCopyPix: (token, cobrancaId) =>
    api.post(
      `/public/portal/${encodeURIComponent(token)}/segunda-via/${encodeURIComponent(cobrancaId)}`,
      {},
      { skipAuthRedirect: true },
    ),
};
