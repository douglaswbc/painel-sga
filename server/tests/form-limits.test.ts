import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sga-limits-'));
process.env.NODE_ENV = 'test';
process.env.PORT = '3994';
process.env.DATABASE_PATH = path.join(tmpDir, 'test.db');
process.env.UPLOAD_DIR = path.join(tmpDir, 'uploads');
process.env.JWT_SECRET = 'test-jwt-secret-with-more-than-32-characters-12345';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.ENABLE_CRON = 'false';

const { getDb, closeDb } = await import('../db/database.js');
const { resetEnvCache } = await import('../config/env.js');
const { hashPassword } = await import('../utils/crypto.js');
const { signAuthToken } = await import('../middleware/auth.js');
const { createApp } = await import('../app.js');

const formSchemasUrl = new URL('../../src/utils/formSchemas.js', import.meta.url).href;
const formSchemas = (await import(formSchemasUrl)) as {
  FIELD_LIMITS: Record<string, number>;
  validateWithZod: (
    schema: unknown,
    payload: unknown,
  ) => { success: boolean; data: Record<string, unknown> | null; fieldErrors: Record<string, string>; firstError: string | null };
  publicSignupSchema: unknown;
  accountProfileSchema: unknown;
  assetSchema: unknown;
  tenantFullSchema: unknown;
  manualChargeSchema: unknown;
  candidateApplicationSchema: unknown;
};

test.after(() => {
  closeDb();
  resetEnvCache();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Backend Zod limits reject oversized payloads on locatarios, veiculos e cobrancas', async () => {
  const db = getDb();
  const landlordId = crypto.randomUUID();
  const passwordHash = await hashPassword('Senha123!');
  db.prepare(
    `INSERT INTO usuarios (id, email, nome_completo, empresa_nome, password_hash, role, ativo)
     VALUES (?, ?, 'Locador Teste', 'Frota Teste', ?, 'locador', 1)`,
  ).run(landlordId, 'locador@limits.local', passwordHash);

  const token = signAuthToken(landlordId, 'locador');

  const tenantId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO locatarios (id, id_usuario, nome_completo, whatsapp, ativo)
     VALUES (?, ?, 'Locatario Base', '5511999990001', 1)`,
  ).run(tenantId, landlordId);

  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // Locatario: nome_completo > 160
    const badTenantName = await fetch(`${baseUrl}/api/locatarios`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        nome_completo: 'A'.repeat(161),
        whatsapp: '5511999990002',
      }),
    });
    assert.equal(badTenantName.status, 400);

    // Locatario: estado > 2
    const badTenantState = await fetch(`${baseUrl}/api/locatarios`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        nome_completo: 'Maria Silva',
        whatsapp: '5511999990003',
        estado: 'SAO',
      }),
    });
    assert.equal(badTenantState.status, 400);

    // Veiculo: placa > 30 e ano fora de 1900..2100
    const badAssetPlate = await fetch(`${baseUrl}/api/veiculos`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        placa: 'X'.repeat(31),
        modelo: 'Honda CG 160',
      }),
    });
    assert.equal(badAssetPlate.status, 400);

    const badAssetYear = await fetch(`${baseUrl}/api/veiculos`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        placa: 'ABC1234',
        modelo: 'Honda CG 160',
        ano: 1850,
      }),
    });
    assert.equal(badAssetYear.status, 400);

    // Cobranca: valor > 1_000_000 e categoria > 60
    const badChargeValue = await fetch(`${baseUrl}/api/cobrancas`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id_locatario: tenantId,
        valor: 1_000_001,
        data_vencimento: '2026-12-20',
      }),
    });
    assert.equal(badChargeValue.status, 400);

    const badChargeCategory = await fetch(`${baseUrl}/api/cobrancas`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id_locatario: tenantId,
        valor: 150,
        data_vencimento: '2026-12-20',
        categoria: 'C'.repeat(61),
      }),
    });
    assert.equal(badChargeCategory.status, 400);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('Frontend formSchemas.js enforces Zod limits and returns fieldErrors', () => {
  const {
    FIELD_LIMITS,
    validateWithZod,
    publicSignupSchema,
    accountProfileSchema,
    assetSchema,
    tenantFullSchema,
    manualChargeSchema,
    candidateApplicationSchema,
  } = formSchemas;

  const badSignup = validateWithZod(publicSignupSchema, {
    nome_completo: 'A'.repeat(FIELD_LIMITS.nomeCompleto + 1),
    email: 'invalido',
    whatsapp: '123',
    segmento: 'veiculos',
    password: '123',
    confirm_password: '456',
  });
  assert.equal(badSignup.success, false);
  assert.ok(badSignup.fieldErrors.nome_completo);
  assert.ok(badSignup.fieldErrors.email);
  assert.ok(badSignup.fieldErrors.whatsapp);
  assert.ok(badSignup.fieldErrors.password);
  assert.ok(badSignup.fieldErrors.confirm_password);

  const okSignup = validateWithZod(publicSignupSchema, {
    nome_completo: 'João da Silva',
    empresa_nome: 'Locadora Silva',
    email: 'joao@empresa.com',
    whatsapp: '(11) 98888-7777',
    segmento: 'veiculos',
    password: 'Password123',
    confirm_password: 'Password123',
  });
  assert.equal(okSignup.success, true);

  const badSegmentLabel = validateWithZod(accountProfileSchema, {
    nome_completo: 'Locador Teste',
    empresa_nome: 'Empresa',
    whatsapp: '11999990000',
    segmento: 'veiculos',
    segmento_config: {
      itemSingular: 'L'.repeat(FIELD_LIMITS.segmentoLabel + 1),
    },
  });
  assert.equal(badSegmentLabel.success, false);
  assert.ok(badSegmentLabel.fieldErrors['segmento_config.itemSingular']);

  const badAsset = validateWithZod(assetSchema, {
    identificador: 'ABC1234',
    nome: 'Moto 160',
    ano: '1899',
    descricao: 'D'.repeat(FIELD_LIMITS.ativoDescricao + 1),
  });
  assert.equal(badAsset.success, false);
  assert.ok(badAsset.fieldErrors.ano);
  assert.ok(badAsset.fieldErrors.descricao);

  const badTenant = validateWithZod(tenantFullSchema, {
    nome_completo: 'Maria',
    whatsapp: '11999990000',
    estado: 'SPP',
  });
  assert.equal(badTenant.success, false);
  assert.ok(badTenant.fieldErrors.estado);

  const badCharge = validateWithZod(manualChargeSchema, {
    id_locatario: 'loc-1',
    valor: '1000005',
    data_vencimento: '2026-12-20',
  });
  assert.equal(badCharge.success, false);
  assert.ok(badCharge.fieldErrors.valor);

  const badCandidate = validateWithZod(candidateApplicationSchema, {
    nome_completo: 'Candidato Teste',
    whatsapp: '11999990000',
    cpf: '12345678901',
    caucao_disponivel: 'R'.repeat(FIELD_LIMITS.candidatoCaucao + 1),
    observacoes: 'O'.repeat(FIELD_LIMITS.candidatoObservacoes + 1),
  });
  assert.equal(badCandidate.success, false);
  assert.ok(badCandidate.fieldErrors.caucao_disponivel);
  assert.ok(badCandidate.fieldErrors.observacoes);
});
