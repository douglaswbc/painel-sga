import crypto from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { loadEnv } from '../config/env.js';
import { getDb, withTransaction } from '../db/database.js';
import { decryptSecret, encryptSecret, timingSafeEqualStr } from '../utils/crypto.js';
import { PublicError } from './whatsapp-sender.js';

const PLATFORM_AAD = 'platform-saas';
const DEFAULT_PLAN_ID = '00000000-0000-4000-8000-000000000001';
const MP_API = 'https://api.mercadopago.com';

export type SaasSubscriptionStatus =
  | 'pendente_ativacao'
  | 'trial'
  | 'ativa'
  | 'aviso'
  | 'suspensa'
  | 'cortesia'
  | 'cancelada';

export type SaasInvoiceStatus = 'pendente' | 'pago' | 'vencido' | 'cancelado';

export type SaasPlan = {
  id: string;
  slug: string;
  nome: string;
  descricao: string | null;
  valor_mensal: number;
  dias_trial: number;
  dias_aviso: number;
  ativo: boolean;
};

export type SubscriptionSummary = {
  id: string;
  plano_id: string;
  plano_nome: string;
  status: SaasSubscriptionStatus;
  raw_status: SaasSubscriptionStatus;
  valor_mensal: number;
  data_inicio: string;
  proximo_vencimento: string;
  dias_aviso: number;
  dias_atraso: number;
  data_bloqueio: string | null;
  in_warning: boolean;
  blocked: boolean;
  observacoes: string | null;
};

export type SaasInvoice = {
  id: string;
  id_assinatura: string;
  id_usuario: string;
  ciclo_referencia: string;
  valor: number;
  data_vencimento: string;
  status: SaasInvoiceStatus;
  mp_preference_id: string | null;
  mp_payment_id: string | null;
  checkout_url: string | null;
  metodo_pagamento: string | null;
  paid_at: string | null;
  created_at: string;
};

type JsonRecord = Record<string, any>;

export function todayBrtDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDaysBrt(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function addOneMonthClamped(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const targetFirst = new Date(Date.UTC(year, month, 1, 12));
  const targetYear = targetFirst.getUTCFullYear();
  const targetMonth = targetFirst.getUTCMonth();
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0, 12)).getUTCDate();
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}

export function diffDaysBrt(fromDateStr: string, toDateStr: string): number {
  const fromMs = new Date(`${fromDateStr}T12:00:00Z`).getTime();
  const toMs = new Date(`${toDateStr}T12:00:00Z`).getTime();
  return Math.round((toMs - fromMs) / 86400000);
}

function maskToken(token: string | null): string | null {
  if (!token) return null;
  if (token.length <= 10) return '••••••••';
  return `${token.slice(0, 6)}••••••${token.slice(-4)}`;
}

export function getPlatformMpCredentials(): {
  accessToken: string | null;
  webhookSecret: string | null;
  sandbox: boolean;
  source: 'db' | 'env' | 'none';
} {
  const db = getDb();
  const env = loadEnv();
  const row = db
    .prepare(
      `SELECT mp_access_token_ciphertext, mp_webhook_secret_ciphertext, mp_sandbox
       FROM saas_config
       WHERE id = 'default'`,
    )
    .get() as
    | {
        mp_access_token_ciphertext?: string | null;
        mp_webhook_secret_ciphertext?: string | null;
        mp_sandbox?: number;
      }
    | undefined;

  let accessToken: string | null = null;
  let webhookSecret: string | null = null;
  let source: 'db' | 'env' | 'none' = 'none';

  if (row?.mp_access_token_ciphertext) {
    try {
      accessToken = decryptSecret(String(row.mp_access_token_ciphertext), PLATFORM_AAD);
      source = 'db';
    } catch {
      accessToken = null;
    }
  }
  if (!accessToken && env.platformMp.accessToken) {
    accessToken = env.platformMp.accessToken;
    source = 'env';
  }

  if (row?.mp_webhook_secret_ciphertext) {
    try {
      webhookSecret = decryptSecret(String(row.mp_webhook_secret_ciphertext), PLATFORM_AAD);
    } catch {
      webhookSecret = null;
    }
  }
  if (!webhookSecret && env.platformMp.webhookSecret) {
    webhookSecret = env.platformMp.webhookSecret;
  }

  return {
    accessToken,
    webhookSecret,
    sandbox: Number(row?.mp_sandbox ?? 0) === 1,
    source,
  };
}

export function getPlatformMpConfigPublic() {
  const creds = getPlatformMpCredentials();
  const env = loadEnv();
  return {
    configured: Boolean(creds.accessToken),
    sandbox: creds.sandbox,
    has_webhook_secret: Boolean(creds.webhookSecret),
    masked_token: maskToken(creds.accessToken),
    source: creds.source,
    webhook_url: env.urls.platformMpWebhook,
  };
}

export function savePlatformMpConfig(input: {
  access_token?: string;
  webhook_secret?: string;
  sandbox?: boolean;
}) {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = db
    .prepare(
      `SELECT mp_access_token_ciphertext, mp_webhook_secret_ciphertext, mp_sandbox
       FROM saas_config
       WHERE id = 'default'`,
    )
    .get() as
    | {
        mp_access_token_ciphertext: string | null;
        mp_webhook_secret_ciphertext: string | null;
        mp_sandbox: number;
      }
    | undefined;

  let tokenCipher = existing?.mp_access_token_ciphertext ?? null;
  let secretCipher = existing?.mp_webhook_secret_ciphertext ?? null;
  let sandbox = Number(existing?.mp_sandbox ?? 0);

  if (input.access_token !== undefined) {
    const trimmed = input.access_token.trim();
    tokenCipher = trimmed ? encryptSecret(trimmed, PLATFORM_AAD, 'mp') : null;
  }
  if (input.webhook_secret !== undefined) {
    const trimmed = input.webhook_secret.trim();
    secretCipher = trimmed ? encryptSecret(trimmed, PLATFORM_AAD, 'mp') : null;
  }
  if (typeof input.sandbox === 'boolean') {
    sandbox = input.sandbox ? 1 : 0;
  }

  db.prepare(
    `INSERT INTO saas_config (id, mp_access_token_ciphertext, mp_webhook_secret_ciphertext, mp_sandbox, updated_at)
     VALUES ('default', ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       mp_access_token_ciphertext = excluded.mp_access_token_ciphertext,
       mp_webhook_secret_ciphertext = excluded.mp_webhook_secret_ciphertext,
       mp_sandbox = excluded.mp_sandbox,
       updated_at = excluded.updated_at`,
  ).run(tokenCipher, secretCipher, sandbox, now);

  return getPlatformMpConfigPublic();
}

function mapPlanRow(row: JsonRecord): SaasPlan {
  return {
    id: String(row.id),
    slug: String(row.slug),
    nome: String(row.nome),
    descricao: row.descricao ? String(row.descricao) : null,
    valor_mensal: Number(row.valor_mensal),
    dias_trial: Number(row.dias_trial ?? 0),
    dias_aviso: Number(row.dias_aviso ?? 3),
    ativo: Number(row.ativo) === 1,
  };
}

export function getPrimaryPlan(onlyActive = false): SaasPlan | null {
  const db = getDb();
  const where = onlyActive ? 'WHERE ativo = 1' : '';
  const row = db
    .prepare(
      `SELECT id, slug, nome, descricao, valor_mensal, dias_trial, dias_aviso, ativo
       FROM saas_planos
       ${where}
       ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, created_at ASC
       LIMIT 1`,
    )
    .get(DEFAULT_PLAN_ID) as JsonRecord | undefined;

  return row ? mapPlanRow(row) : null;
}

export function updatePrimaryPlan(input: {
  nome: string;
  descricao?: string | null;
  valor_mensal: number;
  dias_trial: number;
  dias_aviso: number;
  ativo: boolean;
}): SaasPlan {
  const db = getDb();
  const existing = getPrimaryPlan(false);
  const now = new Date().toISOString();

  if (!existing) {
    const id = DEFAULT_PLAN_ID;
    db.prepare(
      `INSERT INTO saas_planos (
        id, slug, nome, descricao, valor_mensal, dias_trial, dias_aviso, ativo, created_at, updated_at
      ) VALUES (?, 'plano-padrao', ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.nome.trim(),
      input.descricao ? input.descricao.trim() : null,
      Number(input.valor_mensal),
      input.dias_trial,
      input.dias_aviso,
      input.ativo ? 1 : 0,
      now,
      now,
    );
    return getPrimaryPlan(false)!;
  }

  db.prepare(
    `UPDATE saas_planos
     SET nome = ?, descricao = ?, valor_mensal = ?, dias_trial = ?, dias_aviso = ?, ativo = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    input.nome.trim(),
    input.descricao ? input.descricao.trim() : null,
    Number(input.valor_mensal),
    input.dias_trial,
    input.dias_aviso,
    input.ativo ? 1 : 0,
    now,
    existing.id,
  );

  return getPrimaryPlan(false)!;
}

export function computeSubscriptionSummary(
  row: JsonRecord,
  today = todayBrtDate(),
): SubscriptionSummary {
  const rawStatus = String(row.status) as SaasSubscriptionStatus;
  const diasAviso = Number(row.dias_aviso ?? 3);
  const proximoVencimento = String(row.proximo_vencimento);

  if (rawStatus === 'cortesia') {
    return {
      id: String(row.id),
      plano_id: String(row.id_plano),
      plano_nome: String(row.plano_nome ?? 'Plano Mensal'),
      status: 'cortesia',
      raw_status: rawStatus,
      valor_mensal: Number(row.valor_mensal),
      data_inicio: String(row.data_inicio),
      proximo_vencimento: proximoVencimento,
      dias_aviso: diasAviso,
      dias_atraso: 0,
      data_bloqueio: null,
      in_warning: false,
      blocked: false,
      observacoes: row.observacoes ? String(row.observacoes) : null,
    };
  }

  if (rawStatus === 'cancelada' || rawStatus === 'pendente_ativacao') {
    return {
      id: String(row.id),
      plano_id: String(row.id_plano),
      plano_nome: String(row.plano_nome ?? 'Plano Mensal'),
      status: rawStatus,
      raw_status: rawStatus,
      valor_mensal: Number(row.valor_mensal),
      data_inicio: String(row.data_inicio),
      proximo_vencimento: proximoVencimento,
      dias_aviso: diasAviso,
      dias_atraso: 0,
      data_bloqueio: null,
      in_warning: false,
      blocked: true,
      observacoes: row.observacoes ? String(row.observacoes) : null,
    };
  }

  const diasAtraso = Math.max(0, diffDaysBrt(proximoVencimento, today));
  const dataBloqueio = addDaysBrt(proximoVencimento, diasAviso + 1);

  let effectiveStatus: SaasSubscriptionStatus = rawStatus;
  let inWarning = false;
  let blocked = false;

  if (diasAtraso === 0) {
    effectiveStatus = rawStatus === 'trial' ? 'trial' : 'ativa';
  } else if (diasAtraso <= diasAviso) {
    effectiveStatus = 'aviso';
    inWarning = true;
    blocked = false;
  } else {
    effectiveStatus = 'suspensa';
    inWarning = false;
    blocked = true;
  }

  return {
    id: String(row.id),
    plano_id: String(row.id_plano),
    plano_nome: String(row.plano_nome ?? 'Plano Mensal'),
    status: effectiveStatus,
    raw_status: rawStatus,
    valor_mensal: Number(row.valor_mensal),
    data_inicio: String(row.data_inicio),
    proximo_vencimento: proximoVencimento,
    dias_aviso: diasAviso,
    dias_atraso: diasAtraso,
    data_bloqueio: dataBloqueio,
    in_warning: inWarning,
    blocked,
    observacoes: row.observacoes ? String(row.observacoes) : null,
  };
}

export function getUserSubscriptionSummary(userId: string, today = todayBrtDate()): SubscriptionSummary | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT a.*, p.nome AS plano_nome, p.dias_aviso
       FROM saas_assinaturas a
       INNER JOIN saas_planos p ON p.id = a.id_plano
       WHERE a.id_usuario = ?
       LIMIT 1`,
    )
    .get(userId) as JsonRecord | undefined;

  if (!row) return null;
  return computeSubscriptionSummary(row, today);
}

export function isLandlordSubscriptionActive(userId: string, today = todayBrtDate()): boolean {
  const summary = getUserSubscriptionSummary(userId, today);
  if (!summary) return true; // Contas sem assinatura vinculada (legado/testes) permanecem liberadas até atribuição
  return !summary.blocked;
}

export function createSubscriptionForUser(
  userId: string,
  options: {
    status?: SaasSubscriptionStatus;
    diasTrial?: number;
    proximoVencimento?: string;
    valorMensal?: number;
    observacoes?: string | null;
  } = {},
): SubscriptionSummary {
  const db = getDb();
  const plan = getPrimaryPlan(false);
  if (!plan) {
    throw new PublicError('Nenhum plano configurado na plataforma.', 500);
  }

  const existing = getUserSubscriptionSummary(userId);
  if (existing) return existing;

  const today = todayBrtDate();
  const diasTrial = options.diasTrial ?? plan.dias_trial;
  const status: SaasSubscriptionStatus =
    options.status ?? (diasTrial > 0 ? 'trial' : 'pendente_ativacao');
  const proximoVencimento =
    options.proximoVencimento ??
    (status === 'trial'
      ? addDaysBrt(today, diasTrial)
      : status === 'ativa'
        ? addOneMonthClamped(today)
        : today);

  const subId = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO saas_assinaturas (
      id, id_usuario, id_plano, status, valor_mensal, data_inicio, proximo_vencimento, observacoes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    subId,
    userId,
    plan.id,
    status,
    options.valorMensal ?? plan.valor_mensal,
    today,
    proximoVencimento,
    options.observacoes ?? null,
    now,
    now,
  );

  return getUserSubscriptionSummary(userId, today)!;
}

function mapInvoiceRow(row: JsonRecord): SaasInvoice {
  return {
    id: String(row.id),
    id_assinatura: String(row.id_assinatura),
    id_usuario: String(row.id_usuario),
    ciclo_referencia: String(row.ciclo_referencia),
    valor: Number(row.valor),
    data_vencimento: String(row.data_vencimento),
    status: String(row.status) as SaasInvoiceStatus,
    mp_preference_id: row.mp_preference_id ? String(row.mp_preference_id) : null,
    mp_payment_id: row.mp_payment_id ? String(row.mp_payment_id) : null,
    checkout_url: row.checkout_url ? String(row.checkout_url) : null,
    metodo_pagamento: row.metodo_pagamento ? String(row.metodo_pagamento) : null,
    paid_at: row.paid_at ? String(row.paid_at) : null,
    created_at: String(row.created_at),
  };
}

export function listUserInvoices(userId: string): SaasInvoice[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM saas_faturas
       WHERE id_usuario = ?
       ORDER BY created_at DESC
       LIMIT 36`,
    )
    .all(userId) as JsonRecord[];
  return rows.map(mapInvoiceRow);
}

export function ensureCurrentCycleInvoice(userId: string, today = todayBrtDate()): SaasInvoice {
  const db = getDb();
  const subRow = db
    .prepare(
      `SELECT a.*, p.nome AS plano_nome, p.dias_aviso
       FROM saas_assinaturas a
       INNER JOIN saas_planos p ON p.id = a.id_plano
       WHERE a.id_usuario = ?
       LIMIT 1`,
    )
    .get(userId) as JsonRecord | undefined;

  if (!subRow) {
    throw new PublicError('Sua conta ainda não possui assinatura vinculada.', 404);
  }

  const ciclo = String(subRow.proximo_vencimento);
  const existing = db
    .prepare(
      `SELECT * FROM saas_faturas
       WHERE id_assinatura = ? AND status = 'pendente'
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .get(subRow.id) as JsonRecord | undefined;

  if (existing) {
    return mapInvoiceRow(existing);
  }

  const paidForCycle = db
    .prepare(
      `SELECT * FROM saas_faturas
       WHERE id_assinatura = ? AND ciclo_referencia = ? AND status = 'pago'
       LIMIT 1`,
    )
    .get(subRow.id, ciclo) as JsonRecord | undefined;

  if (paidForCycle) {
    return mapInvoiceRow(paidForCycle);
  }

  const invoiceId = crypto.randomUUID();
  const now = new Date().toISOString();
  const dueDate = subRow.status === 'pendente_ativacao' ? today : ciclo;
  const amount = Math.max(1, Number(subRow.valor_mensal));

  db.prepare(
    `INSERT INTO saas_faturas (
      id, id_assinatura, id_usuario, ciclo_referencia, valor, data_vencimento, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'pendente', ?, ?)`,
  ).run(invoiceId, subRow.id, userId, ciclo, amount, dueDate, now, now);

  const created = db.prepare('SELECT * FROM saas_faturas WHERE id = ?').get(invoiceId) as JsonRecord;
  return mapInvoiceRow(created);
}

async function createMpCheckoutPreference(
  accessToken: string,
  sandbox: boolean,
  invoice: SaasInvoice,
  user: { nome_completo: string | null; email: string },
  planName: string,
): Promise<{ preferenceId: string; checkoutUrl: string }> {
  const env = loadEnv();
  const baseUrl = env.urls.sgaApp;
  const payload = {
    items: [
      {
        id: invoice.id,
        title: `Painel SGA - ${planName}`,
        description: `Assinatura mensal (vencimento ${invoice.data_vencimento})`,
        quantity: 1,
        currency_id: 'BRL',
        unit_price: Number(invoice.valor),
      },
    ],
    payer: {
      name: user.nome_completo || user.email,
      email: user.email,
    },
    payment_methods: {
      excluded_payment_types: [{ id: 'ticket' }],
    },
    external_reference: `saas_fatura:${invoice.id}`,
    notification_url: env.urls.platformMpWebhook,
    back_urls: {
      success: `${baseUrl}/assinatura?pagamento=sucesso&fatura=${invoice.id}`,
      pending: `${baseUrl}/assinatura?pagamento=pendente&fatura=${invoice.id}`,
      failure: `${baseUrl}/assinatura?pagamento=falha&fatura=${invoice.id}`,
    },
    auto_return: 'approved',
    statement_descriptor: 'PAINEL SGA',
  };

  const response = await fetch(`${MP_API}/checkout/preferences`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });

  const data = (await response.json().catch(() => ({}))) as JsonRecord;
  if (!response.ok) {
    throw new PublicError(
      `Mercado Pago retornou erro ao gerar checkout (${response.status}): ${data.message || 'verifique o token da plataforma.'}`,
      502,
    );
  }

  const checkoutUrl = sandbox
    ? String(data.sandbox_init_point || data.init_point || '')
    : String(data.init_point || data.sandbox_init_point || '');

  if (!data.id || !checkoutUrl) {
    throw new PublicError('Mercado Pago não retornou URL do Checkout Pro.', 502);
  }

  return {
    preferenceId: String(data.id),
    checkoutUrl,
  };
}

export async function createCheckoutForUser(
  userId: string,
  faturaId?: string,
): Promise<{ invoice: SaasInvoice; checkout_url: string }> {
  const db = getDb();
  const creds = getPlatformMpCredentials();
  if (!creds.accessToken) {
    throw new PublicError(
      'Mercado Pago da plataforma ainda não está configurado. Contate o administrador.',
      503,
    );
  }

  const user = db
    .prepare('SELECT id, nome_completo, email FROM usuarios WHERE id = ?')
    .get(userId) as { id: string; nome_completo: string | null; email: string } | undefined;

  if (!user) {
    throw new PublicError('Usuário não encontrado.', 404);
  }

  const sub = getUserSubscriptionSummary(userId);
  if (!sub) {
    throw new PublicError('Nenhuma assinatura vinculada à sua conta.', 404);
  }

  let invoice: SaasInvoice | null = null;
  if (faturaId) {
    const row = db
      .prepare('SELECT * FROM saas_faturas WHERE id = ? AND id_usuario = ?')
      .get(faturaId, userId) as JsonRecord | undefined;
    if (!row) throw new PublicError('Fatura não encontrada.', 404);
    invoice = mapInvoiceRow(row);
  } else {
    invoice = ensureCurrentCycleInvoice(userId);
  }

  if (invoice.status === 'pago') {
    throw new PublicError('Esta fatura já foi paga.', 409);
  }
  if (invoice.status === 'cancelado') {
    throw new PublicError('Esta fatura foi cancelada.', 409);
  }

  if (invoice.checkout_url && invoice.mp_preference_id) {
    return { invoice, checkout_url: invoice.checkout_url };
  }

  const pref = await createMpCheckoutPreference(
    creds.accessToken,
    creds.sandbox,
    invoice,
    user,
    sub.plano_nome,
  );

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE saas_faturas
     SET mp_preference_id = ?, checkout_url = ?, updated_at = ?
     WHERE id = ?`,
  ).run(pref.preferenceId, pref.checkoutUrl, now, invoice.id);

  const updated = db.prepare('SELECT * FROM saas_faturas WHERE id = ?').get(invoice.id) as JsonRecord;
  return {
    invoice: mapInvoiceRow(updated),
    checkout_url: pref.checkoutUrl,
  };
}

export function applyApprovedInvoicePayment(
  faturaId: string,
  mpPaymentId: string,
  metodoPagamento: string | null,
  paidAtIso = new Date().toISOString(),
  today = todayBrtDate(),
): { updated: boolean; assinatura: SubscriptionSummary | null } {
  return withTransaction((db) => {
    const invoice = db
      .prepare('SELECT * FROM saas_faturas WHERE id = ?')
      .get(faturaId) as JsonRecord | undefined;

    if (!invoice) {
      return { updated: false, assinatura: null };
    }

    if (invoice.status === 'pago') {
      return {
        updated: false,
        assinatura: getUserSubscriptionSummary(String(invoice.id_usuario), today),
      };
    }

    const upd = db
      .prepare(
        `UPDATE saas_faturas
         SET status = 'pago', mp_payment_id = ?, metodo_pagamento = ?, paid_at = ?, updated_at = ?
         WHERE id = ? AND status <> 'pago'`,
      )
      .run(mpPaymentId, metodoPagamento, paidAtIso, paidAtIso, faturaId);

    if (upd.changes === 0) {
      return {
        updated: false,
        assinatura: getUserSubscriptionSummary(String(invoice.id_usuario), today),
      };
    }

    const sub = db
      .prepare('SELECT * FROM saas_assinaturas WHERE id = ?')
      .get(invoice.id_assinatura) as JsonRecord | undefined;

    if (sub) {
      const currentSummary = computeSubscriptionSummary(
        {
          ...sub,
          plano_nome: '',
          dias_aviso: 3,
        },
        today,
      );
      const cycleRef = String(invoice.ciclo_referencia);
      const baseDate =
        currentSummary.blocked || sub.status === 'trial' || sub.status === 'pendente_ativacao' || cycleRef < today
          ? today
          : cycleRef;
      const nextDueDate = addOneMonthClamped(baseDate);

      db.prepare(
        `UPDATE saas_assinaturas
         SET status = 'ativa',
             proximo_vencimento = ?,
             aviso_inicio_em = NULL,
             suspensa_em = NULL,
             updated_at = ?
         WHERE id = ?`,
      ).run(nextDueDate, paidAtIso, sub.id);
    }

    return {
      updated: true,
      assinatura: getUserSubscriptionSummary(String(invoice.id_usuario), today),
    };
  });
}

export function verifyMercadoPagoWebhookSignature(
  headers: IncomingHttpHeaders,
  dataId: string,
  secret: string,
): boolean {
  const sigHeader = headers['x-signature'];
  const requestId = headers['x-request-id'];
  if (typeof sigHeader !== 'string' || !dataId) return false;

  const parts = Object.fromEntries(
    sigHeader.split(',').map((part) => {
      const idx = part.indexOf('=');
      if (idx <= 0) return ['', ''];
      return [part.slice(0, idx).trim(), part.slice(idx + 1).trim()];
    }),
  );

  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) return false;

  const manifestParts = [`id:${dataId}`];
  if (typeof requestId === 'string' && requestId.trim()) {
    manifestParts.push(`request-id:${requestId.trim()}`);
  }
  manifestParts.push(`ts:${ts}`);
  const manifest = `${manifestParts.join(';')};`;

  const expected = crypto.createHmac('sha256', secret).update(manifest, 'utf8').digest('hex');
  return timingSafeEqualStr(expected, v1.toLowerCase());
}

export async function handlePlatformMpWebhook(
  body: JsonRecord,
  query: Record<string, unknown>,
  headers: IncomingHttpHeaders,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const creds = getPlatformMpCredentials();
  if (!creds.accessToken) {
    return { status: 503, body: { error: 'Mercado Pago da plataforma não configurado.' } };
  }

  const eventType = String(body?.type ?? body?.topic ?? query?.type ?? query?.topic ?? '').toLowerCase();
  const paymentId = String(body?.data?.id ?? query['data.id'] ?? query?.id ?? '').trim();

  if (eventType && eventType !== 'payment') {
    return { status: 200, body: { success: true, ignored: true, type: eventType } };
  }

  if (!paymentId) {
    return { status: 200, body: { success: true, ignored: true, reason: 'missing_payment_id' } };
  }

  if (creds.webhookSecret) {
    const valid = verifyMercadoPagoWebhookSignature(headers, paymentId, creds.webhookSecret);
    if (!valid) {
      return { status: 401, body: { error: 'Assinatura do webhook inválida.' } };
    }
  }

  const mpResponse = await fetch(`${MP_API}/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Bearer ${creds.accessToken}` },
    signal: AbortSignal.timeout(15000),
  });

  const mpPayment = (await mpResponse.json().catch(() => ({}))) as JsonRecord;
  if (!mpResponse.ok) {
    throw new Error(`Mercado Pago retornou HTTP ${mpResponse.status}`);
  }

  const externalRef = String(mpPayment.external_reference ?? '');
  if (!externalRef.startsWith('saas_fatura:')) {
    return { status: 200, body: { success: true, ignored: true, reason: 'not_saas_invoice' } };
  }

  const faturaId = externalRef.slice('saas_fatura:'.length).trim();
  if (!faturaId) {
    return { status: 200, body: { success: true, ignored: true, reason: 'empty_fatura_id' } };
  }

  const db = getDb();
  const fatura = db.prepare('SELECT id, valor FROM saas_faturas WHERE id = ?').get(faturaId) as
    | { id: string; valor: number }
    | undefined;

  if (!fatura) {
    return { status: 200, body: { success: true, ignored: true, reason: 'fatura_not_found' } };
  }

  const paidAmount = Number(mpPayment.transaction_amount ?? 0);
  const paymentStatus = String(mpPayment.status ?? '').toLowerCase();
  if (paymentStatus === 'approved' && paidAmount + 0.01 >= Number(fatura.valor)) {
    const method = mpPayment.payment_type_id
      ? String(mpPayment.payment_type_id)
      : mpPayment.payment_method_id
        ? String(mpPayment.payment_method_id)
        : null;
    const paidAt = mpPayment.date_approved ? String(mpPayment.date_approved) : new Date().toISOString();
    const outcome = applyApprovedInvoicePayment(faturaId, paymentId, method, paidAt);
    return { status: 200, body: { success: true, approved: true, updated: outcome.updated } };
  }

  return { status: 200, body: { success: true, paymentStatus } };
}

export async function syncUserInvoiceWithMercadoPago(
  userId: string,
  faturaId?: string,
): Promise<{ paid: boolean; invoice: SaasInvoice | null; subscription: SubscriptionSummary | null }> {
  const db = getDb();
  const creds = getPlatformMpCredentials();

  const row = faturaId
    ? (db.prepare('SELECT * FROM saas_faturas WHERE id = ? AND id_usuario = ?').get(faturaId, userId) as
        | JsonRecord
        | undefined)
    : (db
        .prepare(
          `SELECT * FROM saas_faturas
           WHERE id_usuario = ? AND status = 'pendente'
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(userId) as JsonRecord | undefined);

  if (!row) {
    return { paid: false, invoice: null, subscription: getUserSubscriptionSummary(userId) };
  }

  if (row.status === 'pago') {
    return {
      paid: true,
      invoice: mapInvoiceRow(row),
      subscription: getUserSubscriptionSummary(userId),
    };
  }

  if (!creds.accessToken) {
    throw new PublicError('Mercado Pago da plataforma não configurado.', 503);
  }

  const externalRef = `saas_fatura:${row.id}`;
  const searchUrl = `${MP_API}/v1/payments/search?external_reference=${encodeURIComponent(externalRef)}&sort=date_created&criteria=desc`;
  const resp = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${creds.accessToken}` },
    signal: AbortSignal.timeout(15000),
  });
  const data = (await resp.json().catch(() => ({}))) as JsonRecord;
  if (!resp.ok) {
    throw new PublicError(`Não foi possível consultar o Mercado Pago (HTTP ${resp.status}).`, 502);
  }

  const results = Array.isArray(data.results) ? (data.results as JsonRecord[]) : [];
  const approved = results.find(
    (p) =>
      String(p.status ?? '').toLowerCase() === 'approved' &&
      Number(p.transaction_amount ?? 0) + 0.01 >= Number(row.valor),
  );

  if (approved) {
    const method = approved.payment_type_id
      ? String(approved.payment_type_id)
      : approved.payment_method_id
        ? String(approved.payment_method_id)
        : null;
    const paidAt = approved.date_approved ? String(approved.date_approved) : new Date().toISOString();
    applyApprovedInvoicePayment(String(row.id), String(approved.id), method, paidAt);
  }

  const updatedRow = db.prepare('SELECT * FROM saas_faturas WHERE id = ?').get(row.id) as JsonRecord;
  return {
    paid: updatedRow.status === 'pago',
    invoice: mapInvoiceRow(updatedRow),
    subscription: getUserSubscriptionSummary(userId),
  };
}

export async function runSaasLifecycle(today = todayBrtDate()): Promise<{
  processed: number;
  warnings: number;
  suspended: number;
  invoicesCreated: number;
}> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT a.*, p.nome AS plano_nome, p.dias_aviso
       FROM saas_assinaturas a
       INNER JOIN saas_planos p ON p.id = a.id_plano
       WHERE a.status IN ('trial', 'ativa', 'aviso', 'suspensa', 'pendente_ativacao')`,
    )
    .all() as JsonRecord[];

  let warnings = 0;
  let suspended = 0;
  let invoicesCreated = 0;
  const nowIso = new Date().toISOString();

  for (const row of rows) {
    const summary = computeSubscriptionSummary(row, today);

    // Sincroniza mudança de estado no banco (aviso nos dias 1..3, suspensão no 4º dia)
    if (summary.status !== row.status) {
      if (summary.status === 'aviso') {
        warnings++;
        db.prepare(
          `UPDATE saas_assinaturas
           SET status = 'aviso',
               aviso_inicio_em = COALESCE(aviso_inicio_em, ?),
               updated_at = ?
           WHERE id = ?`,
        ).run(today, nowIso, row.id);
      } else if (summary.status === 'suspensa') {
        suspended++;
        db.prepare(
          `UPDATE saas_assinaturas
           SET status = 'suspensa',
               suspensa_em = COALESCE(suspensa_em, ?),
               updated_at = ?
           WHERE id = ?`,
        ).run(nowIso, nowIso, row.id);
      }
    }

    // Gera fatura do ciclo 5 dias antes do vencimento (ou imediatamente se já venceu / pendente)
    const daysUntilDue = diffDaysBrt(today, String(row.proximo_vencimento));
    if (daysUntilDue <= 5 || row.status === 'pendente_ativacao') {
      const existing = db
        .prepare(
          `SELECT id FROM saas_faturas
           WHERE id_assinatura = ? AND ciclo_referencia = ? AND status IN ('pendente', 'pago')
           LIMIT 1`,
        )
        .get(row.id, row.proximo_vencimento);

      if (!existing) {
        ensureCurrentCycleInvoice(String(row.id_usuario), today);
        invoicesCreated++;
      }
    }
  }

  return {
    processed: rows.length,
    warnings,
    suspended,
    invoicesCreated,
  };
}
