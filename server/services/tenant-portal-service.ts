import crypto from 'node:crypto';
import { loadEnv } from '../config/env.js';
import { getDb } from '../db/database.js';
import { isLandlordSubscriptionActive } from './saas-billing-service.js';
import { getUserMpToken } from './secrets.js';
import { PublicError } from './whatsapp-sender.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MP_API = 'https://api.mercadopago.com/v1/payments';

type JsonRecord = Record<string, any>;

export function isTenantPortalEnabled(): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT tenant_portal_enabled FROM saas_config WHERE id = 'default'")
    .get() as { tenant_portal_enabled?: number } | undefined;
  return Number(row?.tenant_portal_enabled ?? 0) === 1;
}

export function setTenantPortalEnabled(enabled: boolean): boolean {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO saas_config (id, tenant_portal_enabled, updated_at)
     VALUES ('default', ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       tenant_portal_enabled = excluded.tenant_portal_enabled,
       updated_at = excluded.updated_at`,
  ).run(enabled ? 1 : 0, now);
  return isTenantPortalEnabled();
}

function findTenantByPortalToken(portalToken: string): {
  tenant: JsonRecord;
  owner: JsonRecord;
} {
  if (!isTenantPortalEnabled()) {
    throw new PublicError(
      'O portal público do locatário está desativado no momento.',
      403,
      { code: 'PORTAL_DISABLED' },
    );
  }

  const token = String(portalToken || '').trim();
  if (!UUID_REGEX.test(token)) {
    throw new PublicError('Link do portal inválido.', 404);
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT l.id, l.id_usuario, l.nome_completo, l.email, l.ativo, l.portal_token,
              u.nome_completo AS owner_nome, u.empresa_nome AS owner_empresa,
              u.segmento AS owner_segmento, u.ativo AS owner_ativo
       FROM locatarios l
       INNER JOIN usuarios u ON u.id = l.id_usuario
       WHERE l.portal_token = ?
       LIMIT 1`,
    )
    .get(token) as JsonRecord | undefined;

  if (!row) {
    throw new PublicError('Portal não encontrado.', 404);
  }

  if (Number(row.owner_ativo) !== 1 || !isLandlordSubscriptionActive(String(row.id_usuario))) {
    throw new PublicError('Este portal está temporariamente indisponível.', 403);
  }

  return {
    tenant: {
      id: String(row.id),
      id_usuario: String(row.id_usuario),
      nome_completo: String(row.nome_completo),
      email: row.email ? String(row.email) : null,
      ativo: Number(row.ativo) === 1,
    },
    owner: {
      nome: row.owner_empresa ? String(row.owner_empresa) : String(row.owner_nome || 'Locador'),
      segmento: row.owner_segmento ? String(row.owner_segmento) : 'geral',
    },
  };
}

function isPixExpired(row: JsonRecord): boolean {
  if (row.pix_expired_at) return true;
  if (!row.pix_expires_at) return true;
  const expiresMs = new Date(String(row.pix_expires_at)).getTime();
  return !Number.isFinite(expiresMs) || expiresMs <= Date.now();
}

export function getTenantPortalData(portalToken: string) {
  const { tenant, owner } = findTenantByPortalToken(portalToken);
  const db = getDb();
  const env = loadEnv();

  const charges = db
    .prepare(
      `SELECT id, valor, data_vencimento, data_pagamento, ciclo_cobranca, status,
              pay_token, payment_link, pix_expires_at, pix_expired_at, created_at
       FROM cobrancas
       WHERE id_locatario = ? AND id_usuario = ? AND tipo <> 'despesa'
       ORDER BY data_vencimento DESC, created_at DESC
       LIMIT 80`,
    )
    .all(tenant.id, tenant.id_usuario) as JsonRecord[];

  const cobrancasAbertas = charges
    .filter((c) => c.status === 'pendente' || c.status === 'atrasado')
    .sort((a, b) => String(a.data_vencimento).localeCompare(String(b.data_vencimento)))
    .map((c) => {
      const expired = isPixExpired(c) || !c.payment_link;
      return {
        id: String(c.id),
        valor: Number(c.valor),
        data_vencimento: String(c.data_vencimento),
        ciclo_cobranca: c.ciclo_cobranca ? String(c.ciclo_cobranca) : null,
        status: String(c.status),
        pay_token: c.pay_token ? String(c.pay_token) : null,
        pay_url: c.pay_token ? `${env.urls.sgaApp}/pagar/${c.pay_token}` : null,
        pix_expires_at: c.pix_expires_at ? String(c.pix_expires_at) : null,
        pix_expired: expired,
      };
    });

  const cobrancasPagas = charges
    .filter((c) => c.status === 'pago')
    .sort((a, b) =>
      String(b.data_pagamento || b.data_vencimento).localeCompare(
        String(a.data_pagamento || a.data_vencimento),
      ),
    )
    .slice(0, 50)
    .map((c) => ({
      id: String(c.id),
      valor: Number(c.valor),
      data_vencimento: String(c.data_vencimento),
      data_pagamento: c.data_pagamento ? String(c.data_pagamento) : null,
      ciclo_cobranca: c.ciclo_cobranca ? String(c.ciclo_cobranca) : null,
      status: 'pago',
    }));

  const totalPago = cobrancasPagas.reduce((acc, c) => acc + c.valor, 0);
  const totalAberto = cobrancasAbertas.reduce((acc, c) => acc + c.valor, 0);

  return {
    locatario: {
      nome_completo: tenant.nome_completo,
      ativo: tenant.ativo,
    },
    empresa: owner,
    resumo: {
      total_pago: totalPago,
      total_aberto: totalAberto,
      qtd_pagas: cobrancasPagas.length,
      qtd_abertas: cobrancasAbertas.length,
    },
    cobrancas_abertas: cobrancasAbertas,
    cobrancas_pagas: cobrancasPagas,
  };
}

export async function generateSecondCopyPix(portalToken: string, cobrancaId: string) {
  const { tenant } = findTenantByPortalToken(portalToken);
  const db = getDb();
  const env = loadEnv();

  const charge = db
    .prepare(
      `SELECT id, id_contrato, valor, data_vencimento, status, pay_token, payment_link,
              pix_expires_at, pix_expired_at
       FROM cobrancas
       WHERE id = ? AND id_locatario = ? AND id_usuario = ? AND tipo <> 'despesa'
       LIMIT 1`,
    )
    .get(cobrancaId, tenant.id, tenant.id_usuario) as JsonRecord | undefined;

  if (!charge) {
    throw new PublicError('Cobrança não encontrada.', 404);
  }

  if (charge.status === 'pago') {
    throw new PublicError('Esta cobrança já foi paga.', 409);
  }

  if (charge.status === 'cancelado') {
    throw new PublicError('Esta cobrança foi cancelada pelo locador.', 409);
  }

  const payToken = charge.pay_token ? String(charge.pay_token) : crypto.randomUUID();
  if (!isPixExpired(charge) && typeof charge.payment_link === 'string' && charge.payment_link) {
    return {
      pay_token: payToken,
      pay_url: `${env.urls.sgaApp}/pagar/${payToken}`,
      payment_link: String(charge.payment_link),
      pix_expires_at: String(charge.pix_expires_at),
      reused: true,
    };
  }

  const mpToken = getUserMpToken(tenant.id_usuario);
  if (!mpToken) {
    throw new PublicError(
      'O locador ainda não configurou o recebimento via Mercado Pago.',
      503,
    );
  }

  const expirationDate = new Date(Date.now() + 4 * 60 * 60 * 1000);
  const firstTwoNames = String(tenant.nome_completo).split(' ').slice(0, 2).join(' ') || 'Cliente';
  const idempotencyKey = `sga-2via-${charge.id}-${Math.floor(Date.now() / 60000)}`;

  const mpResponse = await fetch(MP_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${mpToken}`,
      'X-Idempotency-Key': idempotencyKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      description: `2ª via cobrança: ${firstTwoNames}`,
      external_reference: String(charge.id_contrato || charge.id),
      notification_url: env.urls.mpWebhook,
      payer: {
        email: tenant.email || 'financeiro@sga.com',
      },
      payment_method_id: 'pix',
      transaction_amount: Number(charge.valor),
      date_of_expiration: expirationDate.toISOString(),
    }),
    signal: AbortSignal.timeout(20000),
  });

  const mpData = (await mpResponse.json().catch(() => ({}))) as JsonRecord;
  if (!mpResponse.ok) {
    throw new PublicError(
      `Não foi possível gerar a 2ª via no Mercado Pago (HTTP ${mpResponse.status}).`,
      502,
    );
  }

  const mpPaymentId = mpData.id ? String(mpData.id) : null;
  const ticketUrl = mpData.point_of_interaction?.transaction_data?.ticket_url
    ? String(mpData.point_of_interaction.transaction_data.ticket_url)
    : null;

  if (!mpPaymentId || !ticketUrl) {
    throw new PublicError('Mercado Pago não retornou o link do PIX para a 2ª via.', 502);
  }

  db.prepare(
    `UPDATE cobrancas
     SET mercado_pago_id = ?,
         payment_link = ?,
         pix_expires_at = ?,
         pix_expired_at = NULL,
         pay_token = ?
     WHERE id = ? AND id_usuario = ? AND status IN ('pendente', 'atrasado')`,
  ).run(
    mpPaymentId,
    ticketUrl,
    expirationDate.toISOString(),
    payToken,
    charge.id,
    tenant.id_usuario,
  );

  return {
    pay_token: payToken,
    pay_url: `${env.urls.sgaApp}/pagar/${payToken}`,
    payment_link: ticketUrl,
    pix_expires_at: expirationDate.toISOString(),
    reused: false,
  };
}
