import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { loadEnv } from '../config/env.js';
import { SEGMENT_IDS } from '../config/segments.js';
import { getDb, withTransaction } from '../db/database.js';
import { AUTH_COOKIE_NAME, getSafeUserById, signAuthToken } from '../middleware/auth.js';
import { getPublicApplicationMeta, submitPublicCandidateApplication } from '../services/candidatos-service.js';
import {
  createCheckoutForUser,
  createSubscriptionForUser,
  getPlatformMpConfigPublic,
  getPrimaryPlan,
} from '../services/saas-billing-service.js';
import {
  generateSecondCopyPix,
  getTenantPortalData,
} from '../services/tenant-portal-service.js';
import { PublicError } from '../services/whatsapp-sender.js';
import { hashPassword } from '../utils/crypto.js';

const router = Router();

const publicSignupSchema = z.object({
  nome_completo: z.string().trim().min(2, 'Informe seu nome completo.').max(160),
  email: z.string().trim().email('Informe um e-mail válido.').max(200),
  whatsapp: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v.length >= 10 && v.length <= 15, 'Informe um WhatsApp válido com DDD.'),
  empresa_nome: z.string().trim().max(160).optional().nullable(),
  segmento: z.enum(SEGMENT_IDS).optional().default('geral'),
  password: z.string().min(6, 'A senha deve ter pelo menos 6 caracteres.').max(128),
});

router.get('/plano', (_req, res) => {
  const plan = getPrimaryPlan(true);
  const mpConfig = getPlatformMpConfigPublic();
  res.json({
    plan,
    mp_configured: mpConfig.configured,
  });
});

router.post('/cadastro', async (req, res, next) => {
  try {
    const parsed = publicSignupSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' });
      return;
    }

    const plan = getPrimaryPlan(true);
    if (!plan) {
      res.status(403).json({ error: 'Auto-cadastro temporariamente indisponível. Entre em contato com o suporte.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const whatsapp = parsed.data.whatsapp.startsWith('55')
      ? parsed.data.whatsapp
      : `55${parsed.data.whatsapp}`;
    const empresa = parsed.data.empresa_nome?.trim() || null;

    const db = getDb();
    const existingEmail = db
      .prepare('SELECT id FROM usuarios WHERE lower(email) = ?')
      .get(email) as { id: string } | undefined;
    if (existingEmail) {
      res.status(409).json({ error: 'Já existe uma conta cadastrada com este e-mail.' });
      return;
    }

    const existingWhatsapp = db
      .prepare('SELECT id FROM usuarios WHERE whatsapp = ?')
      .get(whatsapp) as { id: string } | undefined;
    if (existingWhatsapp) {
      res.status(409).json({ error: 'Este WhatsApp já está vinculado a outra conta.' });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const userId = crypto.randomUUID();
    const now = new Date().toISOString();

    try {
      withTransaction((tx) => {
        tx.prepare(
          `INSERT INTO usuarios (
            id, nome_completo, whatsapp, email, password_hash, role, empresa_nome, segmento, ativo, created_at
          ) VALUES (?, ?, ?, ?, ?, 'locador', ?, ?, 1, ?)`,
        ).run(
          userId,
          parsed.data.nome_completo,
          whatsapp,
          email,
          passwordHash,
          empresa,
          parsed.data.segmento,
          now,
        );

        createSubscriptionForUser(userId, {
          diasTrial: plan.dias_trial,
          valorMensal: plan.valor_mensal,
        });
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE constraint failed: usuarios.email')) {
        res.status(409).json({ error: 'Já existe uma conta cadastrada com este e-mail.' });
        return;
      }
      if (msg.includes('UNIQUE constraint failed: usuarios.whatsapp')) {
        res.status(409).json({ error: 'Este WhatsApp já está vinculado a outra conta.' });
        return;
      }
      throw err;
    }

    let checkoutUrl: string | null = null;
    if (plan.dias_trial === 0 && getPlatformMpConfigPublic().configured) {
      try {
        const checkout = await createCheckoutForUser(userId);
        checkoutUrl = checkout.checkout_url;
      } catch {
        // Usuário ainda acessará /assinatura para gerar ou tentar novamente
      }
    }

    const user = getSafeUserById(userId)!;
    const token = signAuthToken(user.id, user.role);
    const env = loadEnv();
    const isHttps = env.appPublicUrl.startsWith('https://');

    res.cookie(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.status(201).json({
      token,
      user,
      checkout_url: checkoutUrl,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/inscricao/:token', (req, res) => {
  try {
    res.json(getPublicApplicationMeta(req.params.token));
  } catch (error) {
    if (error instanceof PublicError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Não foi possível validar o link de inscrição.' });
  }
});

router.post('/inscricao', (req, res) => {
  try {
    const contentLength = Number(req.headers['content-length'] ?? 0);
    const result = submitPublicCandidateApplication(req.body ?? {}, contentLength);
    res.json(result);
  } catch (error) {
    if (error instanceof PublicError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Não foi possível enviar a inscrição. Confira os dados e tente novamente.' });
  }
});

router.get('/portal/:token', (req, res) => {
  try {
    res.json(getTenantPortalData(req.params.token));
  } catch (error) {
    if (error instanceof PublicError) {
      res.status(error.status).json({ error: error.message, ...(error.extra ?? {}) });
      return;
    }
    res.status(500).json({ error: 'Não foi possível carregar o portal do cliente.' });
  }
});

router.post('/portal/:token/segunda-via/:cobrancaId', async (req, res) => {
  try {
    res.json(await generateSecondCopyPix(req.params.token, req.params.cobrancaId));
  } catch (error) {
    if (error instanceof PublicError) {
      res.status(error.status).json({ error: error.message, ...(error.extra ?? {}) });
      return;
    }
    res.status(500).json({ error: 'Não foi possível gerar a 2ª via do PIX.' });
  }
});

export default router;
