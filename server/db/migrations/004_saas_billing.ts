import type { DatabaseSync } from 'node:sqlite';

export function applySaasBillingMigration(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS saas_config (
      id TEXT PRIMARY KEY,
      mp_access_token_ciphertext TEXT,
      mp_webhook_secret_ciphertext TEXT,
      mp_sandbox INTEGER NOT NULL DEFAULT 0 CHECK (mp_sandbox IN (0, 1)),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    INSERT OR IGNORE INTO saas_config (id, mp_sandbox)
    VALUES ('default', 0);

    CREATE TABLE IF NOT EXISTS saas_planos (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      nome TEXT NOT NULL,
      descricao TEXT,
      valor_mensal REAL NOT NULL CHECK (valor_mensal > 0),
      dias_trial INTEGER NOT NULL DEFAULT 7 CHECK (dias_trial >= 0 AND dias_trial <= 90),
      dias_aviso INTEGER NOT NULL DEFAULT 3 CHECK (dias_aviso >= 0 AND dias_aviso <= 30),
      ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    INSERT OR IGNORE INTO saas_planos (
      id, slug, nome, descricao, valor_mensal, dias_trial, dias_aviso, ativo
    ) VALUES (
      '00000000-0000-4000-8000-000000000001',
      'plano-padrao',
      'Plano Completo SGA',
      'Acesso completo ao painel de gestão recorrente, cobranças PIX via Mercado Pago, triagem online e automações de WhatsApp.',
      99.90,
      7,
      3,
      1
    );

    CREATE TABLE IF NOT EXISTS saas_assinaturas (
      id TEXT PRIMARY KEY,
      id_usuario TEXT NOT NULL UNIQUE REFERENCES usuarios(id) ON DELETE CASCADE,
      id_plano TEXT NOT NULL REFERENCES saas_planos(id),
      status TEXT NOT NULL CHECK (
        status IN ('pendente_ativacao', 'trial', 'ativa', 'aviso', 'suspensa', 'cortesia', 'cancelada')
      ),
      valor_mensal REAL NOT NULL CHECK (valor_mensal >= 0),
      data_inicio TEXT NOT NULL,
      proximo_vencimento TEXT NOT NULL,
      aviso_inicio_em TEXT,
      suspensa_em TEXT,
      observacoes TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE INDEX IF NOT EXISTS idx_saas_assinaturas_status
      ON saas_assinaturas (status, proximo_vencimento);

    CREATE TABLE IF NOT EXISTS saas_faturas (
      id TEXT PRIMARY KEY,
      id_assinatura TEXT NOT NULL REFERENCES saas_assinaturas(id) ON DELETE CASCADE,
      id_usuario TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      ciclo_referencia TEXT NOT NULL,
      valor REAL NOT NULL CHECK (valor > 0),
      data_vencimento TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pendente', 'pago', 'vencido', 'cancelado')),
      mp_preference_id TEXT,
      mp_payment_id TEXT,
      checkout_url TEXT,
      metodo_pagamento TEXT,
      paid_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_saas_faturas_assinatura_ciclo_ativo
      ON saas_faturas (id_assinatura, ciclo_referencia)
      WHERE status IN ('pendente', 'pago');

    CREATE INDEX IF NOT EXISTS idx_saas_faturas_usuario
      ON saas_faturas (id_usuario, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_saas_faturas_mp_payment
      ON saas_faturas (mp_payment_id)
      WHERE mp_payment_id IS NOT NULL;
  `);
}
