import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

type TableColumn = { name: string };

export function applyTenantPortalSettingMigration(db: DatabaseSync): void {
  const cols = db.prepare("PRAGMA table_info('saas_config')").all() as TableColumn[];
  const names = new Set(cols.map((c) => c.name));

  if (!names.has('tenant_portal_enabled')) {
    db.exec(`
      ALTER TABLE saas_config
      ADD COLUMN tenant_portal_enabled INTEGER NOT NULL DEFAULT 0 CHECK (tenant_portal_enabled IN (0, 1))
    `);
  }

  // Garante que locatários antigos sem portal_token também recebam um identificador único
  const missingTokens = db
    .prepare("SELECT id FROM locatarios WHERE portal_token IS NULL OR trim(portal_token) = ''")
    .all() as Array<{ id: string }>;

  if (missingTokens.length > 0) {
    const updateStmt = db.prepare('UPDATE locatarios SET portal_token = ? WHERE id = ?');
    for (const row of missingTokens) {
      updateStmt.run(crypto.randomUUID(), row.id);
    }
  }
}
