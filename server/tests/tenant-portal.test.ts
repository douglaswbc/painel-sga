import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sga-portal-'));
process.env.NODE_ENV = 'test';
process.env.PORT = '3993';
process.env.DATABASE_PATH = path.join(tmpDir, 'test.db');
process.env.UPLOAD_DIR = path.join(tmpDir, 'uploads');
process.env.JWT_SECRET = 'test-jwt-secret-with-more-than-32-characters-12345';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.ADMIN_EMAIL = 'admin@portal.local';
process.env.ADMIN_PASSWORD = 'AdminPassword123!';
process.env.ENABLE_CRON = 'false';

const { getDb, bootstrapAdmin, closeDb } = await import('../db/database.js');
const { resetEnvCache } = await import('../config/env.js');
const { encryptSecret, hashPassword } = await import('../utils/crypto.js');
const { signAuthToken } = await import('../middleware/auth.js');
const { createApp } = await import('../app.js');

test.after(() => {
  closeDb();
  resetEnvCache();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Portal do locatario: bloqueio role locatario, toggle admin ON/OFF, historico pago e 2a via PIX', async () => {
  const db = getDb();
  await bootstrapAdmin();

  const adminRow = db
    .prepare("SELECT id FROM usuarios WHERE email = 'admin@portal.local'")
    .get() as { id: string };
  const adminToken = signAuthToken(adminRow.id, 'admin');

  const landlordId = crypto.randomUUID();
  const passwordHash = await hashPassword('Senha123!');
  db.prepare(
    `INSERT INTO usuarios (id, email, nome_completo, empresa_nome, password_hash, role, ativo, mp_token_ciphertext)
     VALUES (?, ?, 'Carlos Locador', 'Locadora Portal', ?, 'locador', 1, ?)`,
  ).run(
    landlordId,
    'carlos@portal.local',
    passwordHash,
    encryptSecret('APP_USR-landlord-mp-token-123', landlordId, 'mp'),
  );
  const landlordToken = signAuthToken(landlordId, 'locador');

  const tenantId = crypto.randomUUID();
  const portalToken = crypto.randomUUID();
  db.prepare(
    `INSERT INTO locatarios (id, id_usuario, nome_completo, whatsapp, email, cpf_enc, portal_token, ativo)
     VALUES (?, ?, 'Pedro Inquilino', '5511999990001', 'pedro@cliente.com', ?, ?, 1)`,
  ).run(tenantId, landlordId, encryptSecret('12345678901', landlordId, 'data'), portalToken);

  const paidChargeId = crypto.randomUUID();
  const openValidChargeId = crypto.randomUUID();
  const openExpiredChargeId = crypto.randomUUID();

  db.prepare(
    `INSERT INTO cobrancas (
      id, id_usuario, id_locatario, valor, data_vencimento, data_pagamento, status, tipo, pay_token
    ) VALUES (?, ?, ?, 550.0, '2026-11-10', '2026-11-10T14:00:00Z', 'pago', 'receita', ?)`,
  ).run(paidChargeId, landlordId, tenantId, crypto.randomUUID());

  const futureExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO cobrancas (
      id, id_usuario, id_locatario, valor, data_vencimento, status, tipo, pay_token, payment_link, pix_expires_at
    ) VALUES (?, ?, ?, 550.0, '2026-12-10', 'pendente', 'receita', ?, 'https://mpago.la/ativo-123', ?)`,
  ).run(openValidChargeId, landlordId, tenantId, crypto.randomUUID(), futureExpiry);

  const pastExpiry = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO cobrancas (
      id, id_usuario, id_locatario, valor, data_vencimento, status, tipo, pay_token, payment_link, pix_expires_at, pix_expired_at
    ) VALUES (?, ?, ?, 600.0, '2026-12-01', 'atrasado', 'receita', ?, 'https://mpago.la/expirado-123', ?, ?)`,
  ).run(openExpiredChargeId, landlordId, tenantId, crypto.randomUUID(), pastExpiry, pastExpiry);

  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  const originalFetch = globalThis.fetch;

  try {
    // 1. Admin não pode mais criar usuário com role 'locatario'
    const badRoleRes = await originalFetch(`${baseUrl}/api/admin/usuarios`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: 'invalido@teste.local',
        password: 'Senha123!',
        nome_completo: 'Teste Locatario',
        role: 'locatario',
      }),
    });
    assert.equal(badRoleRes.status, 400);

    // 2. Por padrão, o portal do locatário inicia desativado (403)
    const portalOffRes = await originalFetch(`${baseUrl}/api/public/portal/${portalToken}`);
    assert.equal(portalOffRes.status, 403);
    const portalOffJson = (await portalOffRes.json()) as { code: string };
    assert.equal(portalOffJson.code, 'PORTAL_DISABLED');

    // 3. Admin ativa o portal pelo toggle
    const toggleOnRes = await originalFetch(`${baseUrl}/api/admin/saas/portal-locatario`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(toggleOnRes.status, 200);
    const toggleOnJson = (await toggleOnRes.json()) as { tenant_portal_enabled: boolean };
    assert.equal(toggleOnJson.tenant_portal_enabled, true);

    // /api/auth/me do locador reflete tenant_portal_enabled: true
    const meRes = await originalFetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${landlordToken}` },
    });
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as { user: { tenant_portal_enabled: boolean } };
    assert.equal(meJson.user.tenant_portal_enabled, true);

    // 4. Portal público retorna histórico pago e cobranças em aberto sem vazar CPF
    const portalOnRes = await originalFetch(`${baseUrl}/api/public/portal/${portalToken}`);
    assert.equal(portalOnRes.status, 200);
    const portalData = (await portalOnRes.json()) as {
      locatario: { nome_completo: string; cpf?: string };
      empresa: { nome: string };
      resumo: { total_pago: number; total_aberto: number; qtd_pagas: number; qtd_abertas: number };
      cobrancas_abertas: Array<{ id: string; pix_expired: boolean }>;
      cobrancas_pagas: Array<{ id: string; valor: number }>;
    };
    assert.equal(portalData.locatario.nome_completo, 'Pedro Inquilino');
    assert.equal(portalData.locatario.cpf, undefined);
    assert.equal(portalData.empresa.nome, 'Locadora Portal');
    assert.equal(portalData.resumo.qtd_pagas, 1);
    assert.equal(portalData.resumo.total_pago, 550);
    assert.equal(portalData.resumo.qtd_abertas, 2);
    assert.equal(portalData.resumo.total_aberto, 1150);
    assert.equal(portalData.cobrancas_pagas[0].id, paidChargeId);

    const activeEntry = portalData.cobrancas_abertas.find((c) => c.id === openValidChargeId);
    const expiredEntry = portalData.cobrancas_abertas.find((c) => c.id === openExpiredChargeId);
    assert.equal(activeEntry?.pix_expired, false);
    assert.equal(expiredEntry?.pix_expired, true);

    // 5. 2ª via: cobrança com PIX ativo reaproveita link; cobrança expirada gera novo PIX no Mercado Pago
    const reuseRes = await originalFetch(
      `${baseUrl}/api/public/portal/${portalToken}/segunda-via/${openValidChargeId}`,
      { method: 'POST' },
    );
    assert.equal(reuseRes.status, 200);
    const reuseJson = (await reuseRes.json()) as { reused: boolean; payment_link: string };
    assert.equal(reuseJson.reused, true);
    assert.equal(reuseJson.payment_link, 'https://mpago.la/ativo-123');

    // Cobrança já paga retorna 409
    const paid2ndRes = await originalFetch(
      `${baseUrl}/api/public/portal/${portalToken}/segunda-via/${paidChargeId}`,
      { method: 'POST' },
    );
    assert.equal(paid2ndRes.status, 409);

    globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === 'https://api.mercadopago.com/v1/payments') {
        return new Response(
          JSON.stringify({
            id: 555666777,
            point_of_interaction: {
              transaction_data: {
                ticket_url: 'https://www.mercadopago.com.br/payments/555666777/ticket',
              },
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const freshRes = await originalFetch(
      `${baseUrl}/api/public/portal/${portalToken}/segunda-via/${openExpiredChargeId}`,
      { method: 'POST' },
    );
    assert.equal(freshRes.status, 200);
    const freshJson = (await freshRes.json()) as { reused: boolean; payment_link: string };
    assert.equal(freshJson.reused, false);
    assert.equal(freshJson.payment_link, 'https://www.mercadopago.com.br/payments/555666777/ticket');

    // 6. Admin desativa o toggle novamente e o portal volta a bloquear (403)
    const toggleOffRes = await originalFetch(`${baseUrl}/api/admin/saas/portal-locatario`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(toggleOffRes.status, 200);

    const portalOffAgainRes = await originalFetch(`${baseUrl}/api/public/portal/${portalToken}`);
    assert.equal(portalOffAgainRes.status, 403);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
