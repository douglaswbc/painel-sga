import { z } from 'zod';

/**
 * Limites compartilhados com os schemas Zod do backend (server/routes/*.ts).
 */
export const FIELD_LIMITS = {
  nomeCompleto: 160,
  empresaNome: 160,
  email: 200,
  emailRfc: 254,
  whatsapp: 30,
  whatsappMasked: 20,
  passwordMin: 6,
  passwordMax: 128,
  segmentoLabel: 40,
  planoNome: 120,
  planoDescricao: 400,
  assinaturaObservacoes: 400,
  ativoCodigo: 30,
  ativoNome: 120,
  ativoCategoria: 80,
  ativoMarca: 80,
  ativoDetalhe: 80,
  ativoDescricao: 500,
  fechaduraNome: 120,
  fechaduraIdentificador: 80,
  locatarioDoc: 20,
  locatarioCep: 10,
  locatarioRua: 160,
  locatarioNumero: 20,
  locatarioBairro: 100,
  locatarioCidade: 100,
  locatarioEstado: 2,
  candidatoNome: 120,
  candidatoCaucao: 120,
  candidatoInteresse: 160,
  candidatoObservacoes: 240,
  remetenteNome: 80,
  cobrancaCategoria: 60,
};

export function validateWithZod(schema, payload) {
  const result = schema.safeParse(payload);
  if (result.success) {
    return { success: true, data: result.data, fieldErrors: {}, firstError: null };
  }
  const fieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_form';
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  const firstError = result.error.issues[0]?.message || 'Verifique os campos destacados.';
  return { success: false, data: null, fieldErrors, firstError };
}

export const publicSignupSchema = z
  .object({
    nome_completo: z
      .string()
      .trim()
      .min(2, 'Informe seu nome completo (mínimo 2 caracteres).')
      .max(FIELD_LIMITS.nomeCompleto, `Nome deve ter no máximo ${FIELD_LIMITS.nomeCompleto} caracteres.`),
    empresa_nome: z
      .string()
      .trim()
      .max(FIELD_LIMITS.empresaNome, `Empresa deve ter no máximo ${FIELD_LIMITS.empresaNome} caracteres.`)
      .optional()
      .nullable(),
    email: z
      .string()
      .trim()
      .email('Informe um e-mail válido.')
      .max(FIELD_LIMITS.email, `E-mail deve ter no máximo ${FIELD_LIMITS.email} caracteres.`),
    whatsapp: z
      .string()
      .trim()
      .transform((v) => v.replace(/\D/g, ''))
      .refine((v) => v.length >= 10 && v.length <= 15, 'Informe um WhatsApp válido com DDD (10 a 15 dígitos).'),
    segmento: z.string().trim().min(1),
    password: z
      .string()
      .min(FIELD_LIMITS.passwordMin, `A senha deve ter pelo menos ${FIELD_LIMITS.passwordMin} caracteres.`)
      .max(FIELD_LIMITS.passwordMax, `A senha deve ter no máximo ${FIELD_LIMITS.passwordMax} caracteres.`),
    confirm_password: z.string(),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: 'A confirmação da senha não confere.',
    path: ['confirm_password'],
  });

const optionalSegmentLabel = z
  .string()
  .trim()
  .max(FIELD_LIMITS.segmentoLabel, `Rótulo deve ter no máximo ${FIELD_LIMITS.segmentoLabel} caracteres.`)
  .optional();

export const accountProfileSchema = z.object({
  nome_completo: z
    .string()
    .trim()
    .max(FIELD_LIMITS.nomeCompleto, `Nome deve ter no máximo ${FIELD_LIMITS.nomeCompleto} caracteres.`)
    .optional(),
  whatsapp: z
    .string()
    .trim()
    .max(FIELD_LIMITS.whatsapp, `WhatsApp deve ter no máximo ${FIELD_LIMITS.whatsapp} caracteres.`)
    .optional(),
  empresa_nome: z
    .string()
    .trim()
    .max(FIELD_LIMITS.empresaNome, `Nome da empresa deve ter no máximo ${FIELD_LIMITS.empresaNome} caracteres.`)
    .optional(),
  segmento_config: z
    .object({
      customerSingular: optionalSegmentLabel,
      customerPlural: optionalSegmentLabel,
      itemSingular: optionalSegmentLabel,
      itemPlural: optionalSegmentLabel,
      itemCodeLabel: optionalSegmentLabel,
      itemNameLabel: optionalSegmentLabel,
      usesItems: z.boolean().optional(),
    })
    .nullable()
    .optional(),
});

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1, 'Informe a senha atual.'),
    new_password: z
      .string()
      .min(FIELD_LIMITS.passwordMin, `A nova senha deve ter pelo menos ${FIELD_LIMITS.passwordMin} caracteres.`)
      .max(FIELD_LIMITS.passwordMax, `A nova senha deve ter no máximo ${FIELD_LIMITS.passwordMax} caracteres.`),
    confirm_password: z.string(),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: 'A confirmação da nova senha não confere.',
    path: ['confirm_password'],
  });

export const adminUserCreateSchema = z.object({
  nome_completo: z
    .string()
    .trim()
    .min(1, 'Informe o nome completo.')
    .max(FIELD_LIMITS.nomeCompleto, `Nome deve ter no máximo ${FIELD_LIMITS.nomeCompleto} caracteres.`),
  email: z
    .string()
    .trim()
    .email('Informe um e-mail válido.')
    .max(FIELD_LIMITS.email, `E-mail deve ter no máximo ${FIELD_LIMITS.email} caracteres.`),
  whatsapp: z
    .string()
    .trim()
    .max(FIELD_LIMITS.whatsapp, `WhatsApp deve ter no máximo ${FIELD_LIMITS.whatsapp} caracteres.`)
    .optional(),
  password: z
    .string()
    .min(FIELD_LIMITS.passwordMin, `A senha deve ter pelo menos ${FIELD_LIMITS.passwordMin} caracteres.`)
    .max(FIELD_LIMITS.passwordMax, `A senha deve ter no máximo ${FIELD_LIMITS.passwordMax} caracteres.`),
});

export const adminUserUpdateSchema = z.object({
  nome_completo: z
    .string()
    .trim()
    .min(1, 'Informe o nome completo.')
    .max(FIELD_LIMITS.nomeCompleto, `Nome deve ter no máximo ${FIELD_LIMITS.nomeCompleto} caracteres.`),
  whatsapp: z
    .string()
    .trim()
    .max(FIELD_LIMITS.whatsapp, `WhatsApp deve ter no máximo ${FIELD_LIMITS.whatsapp} caracteres.`)
    .optional(),
});

export const adminPlanSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(2, 'Informe o nome do plano (mínimo 2 caracteres).')
    .max(FIELD_LIMITS.planoNome, `Nome do plano deve ter no máximo ${FIELD_LIMITS.planoNome} caracteres.`),
  descricao: z
    .string()
    .trim()
    .max(FIELD_LIMITS.planoDescricao, `Descrição deve ter no máximo ${FIELD_LIMITS.planoDescricao} caracteres.`)
    .nullable()
    .optional(),
  valor_mensal: z.coerce
    .number()
    .positive('O valor mensal deve ser maior que zero.')
    .max(100000, 'Valor mensal máximo é R$ 100.000,00.'),
  dias_trial: z.coerce.number().int().min(0, 'Mínimo 0 dias.').max(90, 'Máximo 90 dias de trial.'),
  dias_aviso: z.coerce.number().int().min(0, 'Mínimo 0 dias.').max(30, 'Máximo 30 dias de aviso.'),
  ativo: z.boolean(),
});

export const adminSubscriptionSchema = z.object({
  status: z.enum(['pendente_ativacao', 'trial', 'ativa', 'aviso', 'suspensa', 'cortesia', 'cancelada']),
  proximo_vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe uma data válida.'),
  valor_mensal: z.coerce.number().min(0).max(100000).optional(),
  observacoes: z
    .string()
    .trim()
    .max(FIELD_LIMITS.assinaturaObservacoes, `Observações devem ter no máximo ${FIELD_LIMITS.assinaturaObservacoes} caracteres.`)
    .nullable()
    .optional(),
});

export const assetSchema = z.object({
  placa: z
    .string()
    .trim()
    .min(1, 'Código / identificador é obrigatório.')
    .max(FIELD_LIMITS.ativoCodigo, `Código deve ter no máximo ${FIELD_LIMITS.ativoCodigo} caracteres.`),
  categoria: z
    .string()
    .trim()
    .max(FIELD_LIMITS.ativoCategoria, `Categoria deve ter no máximo ${FIELD_LIMITS.ativoCategoria} caracteres.`)
    .optional()
    .nullable(),
  modelo: z
    .string()
    .trim()
    .min(1, 'Nome / modelo é obrigatório.')
    .max(FIELD_LIMITS.ativoNome, `Nome / modelo deve ter no máximo ${FIELD_LIMITS.ativoNome} caracteres.`),
  marca: z
    .string()
    .trim()
    .max(FIELD_LIMITS.ativoMarca, `Marca deve ter no máximo ${FIELD_LIMITS.ativoMarca} caracteres.`)
    .optional()
    .nullable(),
  cor: z
    .string()
    .trim()
    .max(FIELD_LIMITS.ativoDetalhe, `Especificação deve ter no máximo ${FIELD_LIMITS.ativoDetalhe} caracteres.`)
    .optional()
    .nullable(),
  ano: z
    .preprocess(
      (v) => (v === '' || v === null || v === undefined ? null : v),
      z.coerce
        .number()
        .int('Ano inválido.')
        .min(1900, 'Ano deve ser entre 1900 e 2100.')
        .max(2100, 'Ano deve ser entre 1900 e 2100.')
        .nullable(),
    )
    .optional(),
  descricao: z
    .string()
    .trim()
    .max(FIELD_LIMITS.ativoDescricao, `Descrição deve ter no máximo ${FIELD_LIMITS.ativoDescricao} caracteres.`)
    .optional()
    .nullable(),
});

export const lockSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(1, 'Informe o nome da porta.')
    .max(FIELD_LIMITS.fechaduraNome, `Nome deve ter no máximo ${FIELD_LIMITS.fechaduraNome} caracteres.`),
  identificador: z
    .string()
    .trim()
    .min(1, 'Informe o identificador único.')
    .max(FIELD_LIMITS.fechaduraIdentificador, `Identificador deve ter no máximo ${FIELD_LIMITS.fechaduraIdentificador} caracteres.`),
  status: z.enum(['ativo', 'inativo', 'manutencao']),
});

export const tenantQuickSchema = z.object({
  nome_completo: z
    .string()
    .trim()
    .min(1, 'Nome completo é obrigatório.')
    .max(FIELD_LIMITS.nomeCompleto, `Nome deve ter no máximo ${FIELD_LIMITS.nomeCompleto} caracteres.`),
  whatsapp: z
    .string()
    .trim()
    .min(8, 'WhatsApp inválido.')
    .max(FIELD_LIMITS.whatsapp, `WhatsApp deve ter no máximo ${FIELD_LIMITS.whatsapp} caracteres.`),
  cpf: z
    .string()
    .trim()
    .max(FIELD_LIMITS.locatarioDoc, `Documento deve ter no máximo ${FIELD_LIMITS.locatarioDoc} caracteres.`)
    .optional()
    .nullable(),
  email: z
    .union([
      z.literal(''),
      z.string().trim().email('E-mail inválido.').max(FIELD_LIMITS.email, `E-mail deve ter no máximo ${FIELD_LIMITS.email} caracteres.`),
    ])
    .optional()
    .nullable(),
});

export const tenantFullSchema = z.object({
  nome_completo: z
    .string()
    .trim()
    .min(1, 'Nome é obrigatório.')
    .max(FIELD_LIMITS.nomeCompleto, `Nome deve ter no máximo ${FIELD_LIMITS.nomeCompleto} caracteres.`),
  whatsapp: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v.length >= 10 && v.length <= 15, 'WhatsApp inválido. Mínimo 10 dígitos.'),
  email: z
    .union([
      z.literal(''),
      z.string().trim().email('E-mail inválido.').max(FIELD_LIMITS.email, `E-mail deve ter no máximo ${FIELD_LIMITS.email} caracteres.`),
    ])
    .optional()
    .nullable(),
  rua: z
    .string()
    .trim()
    .min(1, 'Logradouro é obrigatório.')
    .max(FIELD_LIMITS.locatarioRua, `Logradouro deve ter no máximo ${FIELD_LIMITS.locatarioRua} caracteres.`),
  numero: z
    .string()
    .trim()
    .min(1, 'Número é obrigatório.')
    .max(FIELD_LIMITS.locatarioNumero, `Número deve ter no máximo ${FIELD_LIMITS.locatarioNumero} caracteres.`),
  bairro: z
    .string()
    .trim()
    .min(1, 'Bairro é obrigatório.')
    .max(FIELD_LIMITS.locatarioBairro, `Bairro deve ter no máximo ${FIELD_LIMITS.locatarioBairro} caracteres.`),
  cidade: z
    .string()
    .trim()
    .min(1, 'Cidade é obrigatória.')
    .max(FIELD_LIMITS.locatarioCidade, `Cidade deve ter no máximo ${FIELD_LIMITS.locatarioCidade} caracteres.`),
  estado: z
    .string()
    .trim()
    .length(2, 'Informe a UF com 2 letras.'),
});

export const manualChargeSchema = z.object({
  valor: z.coerce
    .number()
    .positive('O valor da cobrança deve ser maior que zero.')
    .max(1000000, 'O valor máximo permitido é R$ 1.000.000,00.'),
  data_vencimento: z.string().trim().min(1, 'Informe a data de vencimento.'),
  categoria: z
    .string()
    .trim()
    .max(FIELD_LIMITS.cobrancaCategoria, `Categoria deve ter no máximo ${FIELD_LIMITS.cobrancaCategoria} caracteres.`)
    .optional(),
});

export const candidateApplicationSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(3, 'Informe seu nome completo (mínimo 3 caracteres).')
    .max(FIELD_LIMITS.candidatoNome, `Nome deve ter no máximo ${FIELD_LIMITS.candidatoNome} caracteres.`),
  cpf: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v.length === 11, 'Informe um CPF válido com 11 dígitos.'),
  telefone: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v.length >= 10 && v.length <= 13, 'Informe um telefone válido com DDD.'),
  email: z
    .string()
    .trim()
    .email('Informe um e-mail válido.')
    .max(FIELD_LIMITS.emailRfc, `E-mail deve ter no máximo ${FIELD_LIMITS.emailRfc} caracteres.`),
  caucao_disponivel: z
    .string()
    .trim()
    .max(FIELD_LIMITS.candidatoCaucao, `Máximo de ${FIELD_LIMITS.candidatoCaucao} caracteres.`)
    .optional(),
  interesse: z
    .string()
    .trim()
    .max(FIELD_LIMITS.candidatoInteresse, `Máximo de ${FIELD_LIMITS.candidatoInteresse} caracteres.`)
    .optional(),
  observacoes: z
    .string()
    .trim()
    .max(FIELD_LIMITS.candidatoObservacoes, `Máximo de ${FIELD_LIMITS.candidatoObservacoes} caracteres.`)
    .optional(),
});
