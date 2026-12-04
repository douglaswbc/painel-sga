import { Router, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import {
  createCheckoutForUser,
  getPlatformMpConfigPublic,
  getPrimaryPlan,
  getUserSubscriptionSummary,
  listUserInvoices,
  syncUserInvoiceWithMercadoPago,
} from '../services/saas-billing-service.js';
import { PublicError } from '../services/whatsapp-sender.js';

const router = Router();
router.use(requireAuth);

const checkoutSchema = z.object({
  faturaId: z.string().trim().min(1).optional(),
});

function sendError(res: Response, error: unknown, fallback: string) {
  if (error instanceof PublicError) {
    res.status(error.status).json({ error: error.message, ...(error.extra ?? {}) });
    return;
  }
  const message = error instanceof Error ? error.message : fallback;
  res.status(500).json({ error: message || fallback });
}

router.get('/', (req, res) => {
  try {
    const userId = req.user!.id;
    const subscription = getUserSubscriptionSummary(userId);
    const plan = getPrimaryPlan(false);
    const invoices = listUserInvoices(userId);
    const mpConfig = getPlatformMpConfigPublic();

    res.json({
      subscription,
      plan,
      invoices,
      mp_configured: mpConfig.configured,
    });
  } catch (error) {
    sendError(res, error, 'Não foi possível carregar os dados da assinatura.');
  }
});

router.post('/checkout', async (req, res) => {
  try {
    const parsed = checkoutSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Parâmetros inválidos para gerar checkout.' });
      return;
    }
    const result = await createCheckoutForUser(req.user!.id, parsed.data.faturaId);
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Não foi possível iniciar o checkout no Mercado Pago.');
  }
});

router.post('/verificar', async (req, res) => {
  try {
    const parsed = checkoutSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Parâmetros inválidos.' });
      return;
    }
    const result = await syncUserInvoiceWithMercadoPago(req.user!.id, parsed.data.faturaId);
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Não foi possível verificar o pagamento no Mercado Pago.');
  }
});

export default router;
