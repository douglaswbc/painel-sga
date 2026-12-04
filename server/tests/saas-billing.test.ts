import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sga-saas-'));
process.env.NODE_ENV = 'test';
process.env.PORT = '3995';
process.env.DATABASE_PATH = path.join(tmpDir, 'test.db');
process.env.UPLOAD_DIR = path.join(tmpDir, 'uploads');
process.env.JWT_SECRET = 'test-jwt-secret-with-more-than-32-characters-12345';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.ADMIN_EMAIL = 'admin@saas.local';
process.env.ADMIN_PASSWORD = 'AdminPassword123!';
process.env.ENABLE_CRON = 'false';

const { getDb, bootstrapAdmin, closeDb } = await import('../db/database.js');
const { resetEnvCache } = await import('../config/env.js');
const { signAuthToken } = await import('../middleware/auth.js');
const {
  addDaysBrt,
  computeSubscriptionSummary,
  runSaasLifecycle,
  todayBrtDate,
} = await import('../services/saas-billing-service.js');
const { createApp } = await import('../app.js');

test.after(() => {
  closeDb();
  resetEnvCache();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('SaaS Billing: auto-cadastro, 3 dias de aviso, bloqueio no 4º dia, Checkout Pro e desbloqueio via webhook', async () => {
  const db = getDb();
  await bootstrapAdmin();

  const adminRow = db
    .prepare("SELECT id FROM usuarios WHERE email = 'admin@saas.local'")
    .get() as { id: string };
  const adminToken = signAuthToken(adminRow.id, 'admin');

  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const originalFetch = globalThis.fetch;

  try {
    // 1. Plano público inicial existe
    const planRes = await originalFetch(`${baseUrl}/api/public/plano`);
    assert.equal(planRes.status, 200);
    const planData = (await planRes.json()) as { plan: { nome: string; valor_mensal: number; dias_aviso: number } };
    assert.equal(planData.plan.dias_aviso, 3);
    assert.ok(planData.plan.valor_mensal > 0);

    // 2. Admin configura Mercado Pago da plataforma e ajusta plano
    const mpCfgRes = await originalFetch(`${baseUrl}/api/admin/saas/mercadopago`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        access_token: 'APP_USR-platform-test-token-123456',
        webhook_secret: 'whsec_test_secret_123',
        sandbox: false,
      }),
    });
    assert.equal(mpCfgRes.status, 200);
    const mpCfgJson = (await mpCfgRes.json()) as { mp_config: { configured: boolean; has_webhook_secret: boolean } };
    assert.equal(mpCfgJson.mp_config.configured, true);
    assert.equal(mpCfgJson.mp_config.has_webhook_secret, true);

    const updatePlanRes = await originalFetch(`${baseUrl}/api/admin/saas/plano`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        nome: 'Plano Mensal Pro',
        descricao: 'Plano único completo',
        valor_mensal: 149.9,
        dias_trial: 7,
        dias_aviso: 3,
        ativo: true,
      }),
    });
    assert.equal(updatePlanRes.status, 200);

    // 3. Locador se cadastra pela rota pública (com trial de 7 dias)
    const signupRes = await originalFetch(`${baseUrl}/api/public/cadastro`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome_completo: 'Maria Locadora',
        empresa_nome: 'Frota Maria',
        whatsapp: '11998887766',
        email: 'maria@frotamaria.com',
        segmento: 'veiculos',
        password: 'SenhaSegura123',
      }),
    });
    assert.equal(signupRes.status, 201);
    const signupJson = (await signupRes.json()) as {
      token: string;
      user: { id: string; role: string; subscription: { status: string; blocked: boolean } };
    };
    assert.equal(signupJson.user.role, 'locador');
    assert.equal(signupJson.user.subscription.status, 'trial');
    assert.equal(signupJson.user.subscription.blocked, false);

    const locadorId = signupJson.user.id;
    const locadorToken = signupJson.token;

    // Locador não pode acessar endpoints admin SaaS
    const forbiddenRes = await originalFetch(`${baseUrl}/api/admin/saas/resumo`, {
      headers: { Authorization: `Bearer ${locadorToken}` },
    });
    assert.equal(forbiddenRes.status, 403);

    // Durante o trial, rota operacional funciona
    const navOkRes = await originalFetch(`${baseUrl}/api/dashboard/nav-counts`, {
      headers: { Authorization: `Bearer ${locadorToken}` },
    });
    assert.equal(navOkRes.status, 200);

    // 4. Regra de 3 dias de aviso + bloqueio no 4º dia
    const today = todayBrtDate();
    const due3DaysAgo = addDaysBrt(today, -3);
    db.prepare(
      `UPDATE saas_assinaturas SET status = 'ativa', proximo_vencimento = ? WHERE id_usuario = ?`,
    ).run(due3DaysAgo, locadorId);

    const lifecycleWarning = await runSaasLifecycle(today);
    assert.equal(lifecycleWarning.warnings, 1);
    assert.equal(lifecycleWarning.suspended, 0);
    assert.equal(lifecycleWarning.invoicesCreated, 1);

    // No 3º dia de atraso: status 'aviso', ainda acessa painel operacional!
    const subWarnRes = await originalFetch(`${baseUrl}/api/assinatura`, {
      headers: { Authorization: `Bearer ${locadorToken}` },
    });
    assert.equal(subWarnRes.status, 200);
    const subWarnJson = (await subWarnRes.json()) as {
      subscription: { status: string; dias_atraso: number; in_warning: boolean; blocked: boolean };
    };
    assert.equal(subWarnJson.subscription.status, 'aviso');
    assert.equal(subWarnJson.subscription.dias_atraso, 3);
    assert.equal(subWarnJson.subscription.in_warning, true);
    assert.equal(subWarnJson.subscription.blocked, false);

    const navWarnRes = await originalFetch(`${baseUrl}/api/dashboard/nav-counts`, {
      headers: { Authorization: `Bearer ${locadorToken}` },
    });
    assert.equal(navWarnRes.status, 200);

    // No 4º dia após o vencimento: bloqueia!
    const due4DaysAgo = addDaysBrt(today, -4);
    db.prepare(
      `UPDATE saas_assinaturas SET proximo_vencimento = ? WHERE id_usuario = ?`,
    ).run(due4DaysAgo, locadorId);

    const lifecycleBlock = await runSaasLifecycle(today);
    assert.equal(lifecycleBlock.suspended, 1);

    const blockedOpRes = await originalFetch(`${baseUrl}/api/dashboard/nav-counts`, {
      headers: { Authorization: `Bearer ${locadorToken}` },
    });
    assert.equal(blockedOpRes.status, 402);
    const blockedBody = (await blockedOpRes.json()) as { code: string };
    assert.equal(blockedBody.code, 'SUBSCRIPTION_SUSPENDED');

    // Mas o endpoint /api/assinatura continua acessível para pagar!
    const subBlockedRes = await originalFetch(`${baseUrl}/api/assinatura`, {
      headers: { Authorization: `Bearer ${locadorToken}` },
    });
    assert.equal(subBlockedRes.status, 200);
    const subBlockedJson = (await subBlockedRes.json()) as {
      subscription: { status: string; blocked: boolean };
      invoices: Array<{ id: string; valor: number; status: string }>;
    };
    assert.equal(subBlockedJson.subscription.status, 'suspensa');
    assert.equal(subBlockedJson.subscription.blocked, true);
    assert.equal(subBlockedJson.invoices.length, 1);
    const faturaId = subBlockedJson.invoices[0].id;

    // 5. Mock de fetch externo para Mercado Pago Checkout Pro e pagamento aprovado
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === 'https://api.mercadopago.com/checkout/preferences') {
        return new Response(
          JSON.stringify({
            id: 'pref_saas_123',
            init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref_saas_123',
            sandbox_init_point: 'https://sandbox.mercadopago.com.br/checkout/v1/redirect?pref_id=pref_saas_123',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === 'https://api.mercadopago.com/v1/payments/987654321') {
        return new Response(
          JSON.stringify({
            id: 987654321,
            status: 'approved',
            transaction_amount: 149.9,
            payment_type_id: 'pix',
            external_reference: `saas_fatura:${faturaId}`,
            date_approved: new Date().toISOString(),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const checkoutRes = await originalFetch(`${baseUrl}/api/assinatura/checkout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${locadorToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(checkoutRes.status, 200);
    const checkoutJson = (await checkoutRes.json()) as { checkout_url: string };
    assert.ok(checkoutJson.checkout_url.includes('pref_saas_123'));

    // Webhook com assinatura inválida deve ser rejeitado (401)
    const badWhRes = await originalFetch(`${baseUrl}/api/webhooks/mercadopago/plataforma`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-request-id': 'req-1',
        'x-signature': 'ts=1700000000,v1=deadbeef',
      },
      body: JSON.stringify({ type: 'payment', data: { id: '987654321' } }),
    });
    assert.equal(badWhRes.status, 401);

    // Webhook com assinatura HMAC-SHA256 válida desbloqueia a conta imediatamente
    const ts = '1700000000';
    const requestId = 'req-2';
    const manifest = `id:987654321;request-id:${requestId};ts:${ts};`;
    const validHmac = crypto.createHmac('sha256', 'whsec_test_secret_123').update(manifest, 'utf8').digest('hex');

    const okWhRes = await originalFetch(`${baseUrl}/api/webhooks/mercadopago/plataforma`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-request-id': requestId,
        'x-signature': `ts=${ts},v1=${validHmac}`,
      },
      body: JSON.stringify({ type: 'payment', data: { id: '987654321' } }),
    });
    assert.equal(okWhRes.status, 200);
    const okWhJson = (await okWhRes.json()) as { approved: boolean; updated: boolean };
    assert.equal(okWhJson.approved, true);
    assert.equal(okWhJson.updated, true);

    // Operação volta a responder 200 após o pagamento!
    const navRestoredRes = await originalFetch(`${baseUrl}/api/dashboard/nav-counts`, {
      headers: { Authorization: `Bearer ${locadorToken}` },
    });
    assert.equal(navRestoredRes.status, 200);

    // Verifica função pura computeSubscriptionSummary nas bordas (dia 0, 1..3, 4)
    const baseSub = {
      id: 'sub-1',
      id_plano: 'plan-1',
      plano_nome: 'Plano Teste',
      status: 'ativa',
      valor_mensal: 99.9,
      data_inicio: '2026-11-01',
      proximo_vencimento: '2026-12-01',
      dias_aviso: 3,
    };
    assert.equal(computeSubscriptionSummary(baseSub, '2026-12-01').status, 'ativa');
    assert.equal(computeSubscriptionSummary(baseSub, '2026-12-02').status, 'aviso');
    assert.equal(computeSubscriptionSummary(baseSub, '2026-12-04').status, 'aviso');
    assert.equal(computeSubscriptionSummary(baseSub, '2026-12-04').blocked, false);
    assert.equal(computeSubscriptionSummary(baseSub, '2026-12-05').status, 'suspensa');
    assert.equal(computeSubscriptionSummary(baseSub, '2026-12-05').blocked, true);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
