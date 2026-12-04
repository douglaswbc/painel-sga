import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle, ArrowDown, ArrowUp, CheckCircle2, FileText, Loader2, Pencil, Plus, RefreshCw,
  Send, Smartphone, Trash2, X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { api } from '../services/api';

const statusStyles = {
  APPROVED: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
  PENDING: 'text-amber-300 bg-amber-500/10 border-amber-500/20',
  REJECTED: 'text-red-300 bg-red-500/10 border-red-500/20',
  PAUSED: 'text-orange-300 bg-orange-500/10 border-orange-500/20',
  DISABLED: 'text-slate-400 bg-slate-500/10 border-slate-500/20',
  IN_APPEAL: 'text-violet-300 bg-violet-500/10 border-violet-500/20',
  PENDING_DELETION: 'text-slate-400 bg-slate-500/10 border-slate-500/20',
};

const languages = [
  ['pt_BR', 'Português (Brasil)'], ['pt_PT', 'Português (Portugal)'], ['en_US', 'Inglês (EUA)'],
  ['en', 'Inglês'], ['en_GB', 'Inglês (Reino Unido)'], ['es', 'Espanhol'],
  ['es_MX', 'Espanhol (México)'], ['fr', 'Francês'], ['fr_CA', 'Francês (Canadá)'],
  ['de', 'Alemão'], ['it', 'Italiano'], ['nl', 'Holandês'], ['ru', 'Russo'],
  ['ar', 'Árabe'], ['hi', 'Hindi'], ['id', 'Indonésio'], ['ja', 'Japonês'],
  ['ko', 'Coreano'], ['zh_CN', 'Chinês (China)'], ['zh_HK', 'Chinês (Hong Kong)'],
  ['tr', 'Turco'], ['pl', 'Polonês'], ['uk', 'Ucraniano'], ['sv', 'Sueco'],
  ['da', 'Dinamarquês'], ['fi', 'Finlandês'], ['no', 'Norueguês'], ['he', 'Hebraico'],
  ['th', 'Tailandês'], ['vi', 'Vietnamita'], ['ms', 'Malaio'], ['fil', 'Filipino'],
  ['sw', 'Suaíli'], ['el', 'Grego'], ['ro', 'Romeno'], ['hu', 'Húngaro'],
  ['cs', 'Tcheco'], ['sk', 'Eslovaco'], ['hr', 'Croata'], ['bg', 'Búlgaro'],
  ['sr', 'Sérvio'], ['ca', 'Catalão'], ['af', 'Africâner'], ['bn', 'Bengali'],
  ['fa', 'Persa'], ['ur', 'Urdu'], ['ta', 'Tâmil'], ['te', 'Telugu'],
  ['mr', 'Marata'], ['gu', 'Guzerate'], ['pa', 'Punjabi'], ['am', 'Amárico'],
  ['az', 'Azerbaijano'], ['lo', 'Laosiano'], ['ne', 'Nepalês'], ['uz', 'Uzbeque'],
].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
// Keep Brazilian Portuguese as the initial option even though the list is alphabetized.
const orderedLanguages = [languages.find(([code]) => code === 'pt_BR'), ...languages.filter(([code]) => code !== 'pt_BR')];

// Link curto de pagamento usado como sugestao no botao de site. A Meta recebe
// a variavel no fim e o SGA troca pelo codigo da cobranca em cada envio.
const DEFAULT_PAYMENT_URL = `${typeof window !== 'undefined' ? window.location.origin : ''}/pagar/{{1}}`;
const DEFAULT_PAYMENT_EXAMPLE = '00000000-0000-4000-8000-000000000000';

const initialDraft = () => ({
  name: '', category: 'UTILITY', language: 'pt_BR',
  headerType: 'none', headerText: '', headerFormat: 'IMAGE', headerHandle: '',
  body: '', examples: {}, footer: '', buttonMode: 'none',
  quickReplies: [''], ctaTypes: [], phoneLabel: '', countryCode: '+55', phoneNumber: '',
  websiteLabel: '', websiteMode: 'dynamic', websiteUrl: DEFAULT_PAYMENT_URL, websiteExample: DEFAULT_PAYMENT_EXAMPLE,
});

const getVariables = (text) => [...new Set([...text.matchAll(/\{\{(\d+)\}\}/g)].map((match) => Number(match[1])))].sort((a, b) => a - b);
const hasUnsupportedVariableSyntax = (text) => {
  const textWithoutVariables = text.replace(/\{\{\d+\}\}/g, '');
  return textWithoutVariables.includes('{{') || textWithoutVariables.includes('}}');
};
const isSequential = (variables) => variables.every((value, index) => value === index + 1);

// A Meta rejeita variaveis no inicio ou no fim do corpo (subcode 2388299).
const startsWithVariable = (text) => /^\s*\{\{\d+\}\}/.test(String(text || ''));
const endsWithVariable = (text) => /\{\{\d+\}\}\s*[.,;:!?…]*\s*$/.test(String(text || ''));

// A Meta exige cerca de 3 palavras por variavel (subcode 2388293).
const templateTokenCount = (text) => String(text || '').trim().split(/\s+/).filter(Boolean).length;
const minimumTokensFor = (variableCount) => variableCount * 3 + 1;

const getTemplateParameterSlots = (components = []) => {
  const ordered = [
    ...components.filter((component) => String(component.type).toUpperCase() === 'HEADER'),
    ...components.filter((component) => String(component.type).toUpperCase() === 'BODY'),
    ...components.filter((component) => String(component.type).toUpperCase() === 'BUTTONS'),
  ];
  const slots = [];
  for (const component of ordered) {
    const type = String(component.type).toUpperCase();
    const texts = type === 'BUTTONS'
      ? (component.buttons || []).map((button, index) => ({ text: button.url, label: `Botão de site ${index + 1}`, kind: 'button' }))
      : [{ text: component.text, label: type === 'HEADER' ? 'Cabeçalho' : 'Corpo', kind: 'text' }];
    for (const item of texts) {
      const variables = [...new Set([...(String(item.text || '').matchAll(/\{\{(\d+)\}\}/g))].map((match) => Number(match[1])))].sort((a, b) => a - b);
      for (const variable of variables) slots.push({ position: slots.length + 1, variable, kind: item.kind, label: `${item.label} · variável {{${variable}}}` });
    }
  }
  return slots;
};

const usageFields = {
  charge: [
    ['tenant_first_name', 'Primeiro nome do locatário'],
    ['amount', 'Valor da cobrança'],
    ['due_date', 'Data de vencimento'],
    ['payment_link', 'Link PIX da cobrança (corpo)'],
    ['payment_token', 'Código do botão "Pagar" (link curto)'],
  ],
  payment_confirmation: [
    ['tenant_first_name', 'Primeiro nome do locatário'],
    ['amount', 'Valor pago'],
    ['paid_at', 'Data do pagamento'],
  ],
  avulso: [
    ['tenant_first_name', 'Primeiro nome do locatário'],
    ['tenant_name', 'Nome completo do locatário'],
  ],
};

// Templates da Meta com botao de URL podem ser corrigidos pelo SGA: o Manager
// trava o botao depois da aprovacao, mas a Graph API aceita substituir os
// componentes (com reavaliacao automatica).
const getUrlButton = (template) => {
  const component = (template?.components || []).find((item) => String(item.type).toUpperCase() === 'BUTTONS');
  const urlButtons = (component?.buttons || []).filter((button) => String(button.type).toUpperCase() === 'URL');
  if (!urlButtons.length) return null;
  const button = urlButtons[0];
  const url = String(button.url || '');
  const occurrences = (url.match(/\{\{\d+\}\}/g) || []).length;
  const needsFix = occurrences > 1 || url.includes('%7B%7B') || url.includes('%7D%7D')
    || (occurrences === 1 && !url.endsWith('{{1}}'));
  return {
    label: String(button.text || ''),
    url,
    example: Array.isArray(button.example) ? String(button.example[0] || '') : '',
    needsFix,
    dynamic: occurrences > 0,
  };
};

const EDITABLE_BUTTON_STATUSES = new Set(['APPROVED', 'REJECTED', 'PAUSED']);

// Converte os componentes que a Meta devolve na lista para o rascunho do
// formulario, permitindo editar o template inteiro pelo SGA.
const draftFromTemplate = (template) => {
  const components = template?.components || [];
  const header = components.find((item) => String(item.type).toUpperCase() === 'HEADER');
  const body = components.find((item) => String(item.type).toUpperCase() === 'BODY');
  const footer = components.find((item) => String(item.type).toUpperCase() === 'FOOTER');
  const buttons = (components.find((item) => String(item.type).toUpperCase() === 'BUTTONS')?.buttons) || [];
  const bodyText = String(body?.text || '');
  const variables = getVariables(bodyText);
  const examples = {};
  const bodyExamples = body?.example?.body_text?.[0];
  if (Array.isArray(bodyExamples)) {
    variables.forEach((variable, index) => { examples[variable] = String(bodyExamples[index] || ''); });
  }
  const headerFormat = String(header?.format || '').toUpperCase();
  const quickReplies = buttons.filter((button) => String(button.type).toUpperCase() === 'QUICK_REPLY').map((button) => String(button.text || ''));
  const ctaButtons = buttons.filter((button) => ['URL', 'PHONE_NUMBER'].includes(String(button.type).toUpperCase()));
  const site = ctaButtons.find((button) => String(button.type).toUpperCase() === 'URL');
  const phone = ctaButtons.find((button) => String(button.type).toUpperCase() === 'PHONE_NUMBER');
  const siteUrl = String(site?.url || '');
  const phoneDigits = String(phone?.phone_number || '').replace(/\D/g, '');
  let countryCode = '+55';
  let phoneNumber = '';
  if (phoneDigits) {
    if (phoneDigits.startsWith('55') && phoneDigits.length >= 11) {
      phoneNumber = phoneDigits.slice(2);
    } else {
      countryCode = `+${phoneDigits.slice(0, 2)}`;
      phoneNumber = phoneDigits.slice(2);
    }
  }
  return {
    ...initialDraft(),
    name: template?.name || '',
    category: template?.category || 'UTILITY',
    language: template?.language || 'pt_BR',
    headerType: header ? (headerFormat === 'TEXT' ? 'text' : 'media') : 'none',
    headerText: headerFormat === 'TEXT' ? String(header?.text || '') : '',
    headerFormat: headerFormat && headerFormat !== 'TEXT' ? headerFormat : 'IMAGE',
    headerHandle: String(header?.example?.header_handle?.[0] || ''),
    body: bodyText,
    examples,
    footer: String(footer?.text || ''),
    buttonMode: quickReplies.length ? 'quick' : ctaButtons.length ? 'cta' : 'none',
    quickReplies: quickReplies.length ? quickReplies : [''],
    ctaTypes: [phone ? 'phone' : '', site ? 'website' : ''].filter(Boolean),
    phoneLabel: String(phone?.text || ''),
    countryCode,
    phoneNumber,
    websiteLabel: String(site?.text || ''),
    websiteMode: /\{\{\d+\}\}/.test(siteUrl) ? 'dynamic' : 'static',
    websiteUrl: siteUrl,
    websiteExample: Array.isArray(site?.example) ? String(site.example[0] || '') : '',
  };
};

const readSavedDraft = (storageKey) => {
  if (!storageKey) return initialDraft();
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    return saved ? { ...initialDraft(), ...saved, examples: saved.examples || {} } : initialDraft();
  } catch { return initialDraft(); }
};

// A Meta aceita apenas letras minusculas, numeros e "_" no nome do template.
// Normaliza enquanto o usuario digita: espacos viram "_", acentos sao removidos
// e qualquer outro caractere invalido tambem vira "_".
const normalizeTemplateName = (value) => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '_')
  .replace(/^[^a-z]+/, '');

function Counter({ value, limit }) {
  const overLimit = value.length > limit;
  return <span className={`text-[10px] tabular-nums ${overLimit ? 'text-red-400' : 'text-slate-500'}`}>{value.length} / {limit}</span>;
}

function FieldLabel({ children, htmlFor, right }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-center justify-between gap-3 text-xs font-semibold text-slate-300">
      <span>{children}</span>{right}
    </label>
  );
}

function highlightTemplateVariables(text) {
  return String(text || '').split(/(\{\{\d+\}\})/g).map((part, index) => (
    /^\{\{\d+\}\}$/.test(part)
      ? <span key={`${part}-${index}`} className="rounded bg-indigo-500/20 px-1 font-bold text-indigo-200">{part}</span>
      : <React.Fragment key={`text-${index}`}>{part}</React.Fragment>
  ));
}

function TemplateAssociationPreview({ template }) {
  const components = template.components || [];
  const header = components.find((component) => String(component.type).toUpperCase() === 'HEADER');
  const body = components.find((component) => String(component.type).toUpperCase() === 'BODY');
  const footer = components.find((component) => String(component.type).toUpperCase() === 'FOOTER');
  const buttons = components.find((component) => String(component.type).toUpperCase() === 'BUTTONS')?.buttons || [];
  const headerFormat = String(header?.format || '').toUpperCase();
  const mediaLabel = { IMAGE: 'Imagem', VIDEO: 'Vídeo', DOCUMENT: 'Documento', LOCATION: 'Localização' }[headerFormat];

  return (
    <aside className="rounded-xl border border-slate-700 bg-slate-900/70 p-4">
      <div className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-300"><Smartphone size={15} className="text-emerald-400" />Prévia do template</div>
      <div className="apple-dark-preview mx-auto max-w-sm rounded-[1.5rem] border border-slate-700 bg-[#e5ddd5] p-3 shadow-inner">
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"><span className="grid h-7 w-7 place-items-center rounded-full bg-emerald-100 text-emerald-800">WA</span>WhatsApp</div>
        <div className="max-w-[92%] rounded-xl rounded-tl-sm bg-white p-3 text-sm leading-relaxed text-slate-800 shadow-sm">
          {header && <div className="mb-2 font-semibold">{header.text ? highlightTemplateVariables(header.text) : <span className="text-slate-500">[{mediaLabel || 'Cabeçalho de mídia'}]</span>}</div>}
          <div className="whitespace-pre-wrap">{body?.text ? highlightTemplateVariables(body.text) : <span className="text-slate-500">O corpo do template aparecerá aqui.</span>}</div>
          {footer?.text && <div className="mt-2 text-xs text-slate-500">{footer.text}</div>}
          <div className="mt-1 text-right text-[10px] text-slate-400">Agora</div>
        </div>
        {buttons.map((button, index) => <div key={`${button.type}-${index}`} className="mx-auto mt-1 max-w-[92%] rounded-lg bg-white px-3 py-2 text-center text-xs font-semibold text-blue-600 shadow-sm">{button.text || `Botão ${index + 1}`}{button.url ? <span className="block truncate text-[10px] font-normal text-slate-500">{highlightTemplateVariables(button.url)}</span> : null}</div>)}
        {!buttons.length && <p className="mt-2 px-1 text-[10px] text-slate-500">As variáveis destacadas são substituídas pelos campos associados ao lado.</p>}
      </div>
    </aside>
  );
}

function TemplateForm({ busy, storageKey, initialDraft: providedDraft, editing = false, status = '', onClose, onCancel, onSubmit }) {
  const [draft, setDraft] = useState(() => {
    const base = providedDraft || readSavedDraft(storageKey);
    return editing ? base : { ...base, name: normalizeTemplateName(base.name) };
  });
  const [attempted, setAttempted] = useState(false);
  const variables = useMemo(() => getVariables(draft.body), [draft.body]);

  useEffect(() => {
    // O editor nao sobrescreve o rascunho de criacao salvo na aba.
    if (!storageKey || editing) return;
    try { sessionStorage.setItem(storageKey, JSON.stringify(draft)); } catch {}
  }, [draft, storageKey, editing]);

  const update = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const setQuickReply = (index, value) => setDraft((current) => ({
    ...current,
    quickReplies: current.quickReplies.map((reply, replyIndex) => replyIndex === index ? value : reply),
  }));
  const toggleCtaType = (type) => setDraft((current) => {
    const enabled = !current.ctaTypes.includes(type);
    const next = {
      ...current,
      ctaTypes: enabled ? [...current.ctaTypes, type] : current.ctaTypes.filter((item) => item !== type),
    };
    if (type === 'website' && enabled && !current.websiteUrl.trim()) {
      next.websiteMode = 'dynamic';
      next.websiteUrl = DEFAULT_PAYMENT_URL;
      next.websiteExample = current.websiteExample || DEFAULT_PAYMENT_EXAMPLE;
    }
    return next;
  });

  const changeWebsiteMode = (mode) => setDraft((current) => {
    let url = current.websiteUrl.trim();
    if (mode === 'static' && url.endsWith('{{1}}')) url = url.slice(0, -5);
    if (mode === 'dynamic' && url && !/\{\{\d+\}\}/.test(url)) url = `${url}{{1}}`;
    return { ...current, websiteMode: mode, websiteUrl: url };
  });

  const errors = useMemo(() => {
    const result = {};
    if (!/^[a-z][a-z0-9_]{0,511}$/.test(draft.name)) result.name = 'Use letras minúsculas, números e _, começando por uma letra.';
    if (!draft.category) result.category = 'Selecione uma categoria.';
    if (!draft.language) result.language = 'Selecione um idioma.';
    if (!draft.body.trim()) result.body = 'O corpo da mensagem é obrigatório.';
    else if (draft.body.length > 1024) result.body = 'O corpo ultrapassou 1.024 caracteres.';
    else if (!isSequential(variables)) result.body = 'Use variáveis sequenciais: {{1}}, {{2}}, {{3}}... sem pular números.';
    else if (hasUnsupportedVariableSyntax(draft.body)) result.body = 'Variável inválida. Use o formato {{1}}, {{2}}, {{3}}...';
    else if (startsWithVariable(draft.body) || endsWithVariable(draft.body)) result.body = 'A Meta não aceita variáveis no início ou no fim do corpo. Reescreva a mensagem.';
    else if (variables.length && templateTokenCount(draft.body) < minimumTokensFor(variables.length)) {
      result.body = `O corpo é curto demais para ${variables.length} variável${variables.length > 1 ? 'e' : 'is'}. A Meta pede ao menos ${minimumTokensFor(variables.length) - variables.length} palavras além das variáveis.`;
    }
    if (variables.some((variable) => !(draft.examples[variable] || '').trim())) result.examples = 'Preencha um exemplo para cada variável do corpo.';
    if (variables.some((variable) => (draft.examples[variable] || '').length > 60)) result.examples = 'Cada exemplo pode ter no máximo 60 caracteres.';
    if (draft.headerType === 'text') {
      if (!draft.headerText.trim()) result.headerText = 'O texto do cabeçalho é obrigatório.';
      else if (draft.headerText.length > 60) result.headerText = 'O cabeçalho pode ter no máximo 60 caracteres.';
      else if (draft.headerText.includes('{{') || draft.headerText.includes('}}')) result.headerText = 'O cabeçalho de texto não aceita variáveis.';
    }
    if (draft.headerType === 'media' && draft.headerFormat !== 'LOCATION' && !draft.headerHandle.trim()) {
      result.headerHandle = 'Informe uma URL pública HTTPS para a mídia de exemplo.';
    } else if (draft.headerType === 'media' && draft.headerFormat !== 'LOCATION') {
      try {
        if (new URL(draft.headerHandle).protocol !== 'https:') result.headerHandle = 'Use uma URL HTTPS pública.';
      } catch { result.headerHandle = 'Informe uma URL HTTPS pública válida.'; }
    }
    if (draft.footer.length > 60) result.footer = 'O rodapé pode ter no máximo 60 caracteres.';
    if (draft.footer.includes('{{') || draft.footer.includes('}}')) result.footer = 'Variáveis devem ser colocadas no corpo da mensagem.';
    if (draft.buttonMode === 'quick') {
      if (!draft.quickReplies.length || draft.quickReplies.some((label) => !label.trim())) result.quickReplies = 'Preencha o texto de cada resposta rápida.';
      else if (draft.quickReplies.some((label) => label.length > 25)) result.quickReplies = 'Cada botão pode ter no máximo 25 caracteres.';
      else if (draft.quickReplies.length > 3) result.quickReplies = 'São permitidos até 3 botões.';
    }
    if (draft.buttonMode === 'cta') {
      if (draft.ctaTypes.length === 2 && new Set(draft.ctaTypes).size !== 2) result.cta = 'Os dois botões precisam ter tipos diferentes.';
      if (draft.ctaTypes.includes('phone')) {
        if (!draft.phoneLabel.trim() || draft.phoneLabel.length > 25) result.phoneLabel = 'Informe um texto de até 25 caracteres.';
        if (!/^\+?[1-9]\d{7,14}$/.test(`${draft.countryCode}${draft.phoneNumber}`.replace(/\s/g, '')) || !/^\+?\d{1,4}$/.test(draft.countryCode) || !/^\d{6,14}$/.test(draft.phoneNumber)) {
          result.phoneNumber = 'Informe código do país e telefone válidos.';
        }
      }
      if (draft.ctaTypes.includes('website')) {
        if (!draft.websiteLabel.trim() || draft.websiteLabel.length > 25) result.websiteLabel = 'Informe um texto de até 25 caracteres.';
        if (draft.websiteUrl.length > 2000) result.websiteUrl = 'A URL pode ter no máximo 2.000 caracteres.';
        const websiteVariables = draft.websiteUrl.match(/\{\{\d+\}\}/g) || [];
        try {
          const url = new URL(draft.websiteUrl.replace('{{1}}', 'exemplo'));
          if (url.protocol !== 'https:' || (draft.websiteMode === 'dynamic' && (websiteVariables.length !== 1 || websiteVariables[0] !== '{{1}}' || !draft.websiteUrl.endsWith('{{1}}')))
            || (draft.websiteMode === 'static' && websiteVariables.length > 0)) result.websiteUrl = 'Use uma URL HTTPS estática ou, na opção dinâmica, termine com {{1}}.';
        } catch { result.websiteUrl = 'Informe uma URL HTTPS válida.'; }
        if (draft.websiteMode === 'dynamic') {
          if (!draft.websiteExample.trim()) result.websiteExample = 'Informe um exemplo para o trecho variável da URL.';
        }
        if (draft.ctaTypes.length === 0) result.cta = 'Selecione ao menos um tipo de botão CTA.';
      }
    }
    return result;
  }, [draft, variables]);

  const formIsValid = Object.keys(errors).length === 0;
  const previewBody = draft.body.replace(/\{\{(\d+)\}\}/g, (_match, number) => draft.examples[number] || `variável ${number}`);
  const previewPhone = `${draft.countryCode} ${draft.phoneNumber}`.trim();

  const buildComponents = () => {
    const components = [];
    if (draft.headerType === 'text') {
      components.push({ type: 'header', format: 'text', text: draft.headerText });
    } else if (draft.headerType === 'media') {
      const header = { type: 'header', format: draft.headerFormat.toLowerCase() };
      if (draft.headerFormat !== 'LOCATION') header.example = { header_handle: [draft.headerHandle.trim()] };
      components.push(header);
    }
    const body = { type: 'body', text: draft.body };
    if (variables.length) body.example = { body_text: [variables.map((variable) => draft.examples[variable].trim())] };
    components.push(body);
    if (draft.footer.trim()) components.push({ type: 'footer', text: draft.footer });
    if (draft.buttonMode === 'quick') {
      components.push({ type: 'buttons', buttons: draft.quickReplies.map((text) => ({ type: 'quick_reply', text: text.trim() })) });
    } else if (draft.buttonMode === 'cta') {
      const buttons = [];
      if (draft.ctaTypes.includes('phone')) {
        buttons.push({ type: 'phone_number', text: draft.phoneLabel.trim(), phone_number: `${draft.countryCode}${draft.phoneNumber}`.replace(/\D/g, '') });
      }
      if (draft.ctaTypes.includes('website')) {
        const button = { type: 'url', text: draft.websiteLabel.trim(), url: draft.websiteUrl.trim() };
        if (draft.websiteMode === 'dynamic') button.example = [draft.websiteExample.trim()];
        buttons.push(button);
      }
      if (buttons.length) components.push({ type: 'buttons', buttons });
    }
    return components;
  };

  const submit = (event) => {
    event.preventDefault();
    setAttempted(true);
    if (!formIsValid || busy) return;
    onSubmit({
      name: draft.name.trim(), category: draft.category, language: draft.language,
      components: buildComponents(),
    });
  };

  const inputClass = (invalid = false) => `w-full bg-[#e8e8ed] border rounded-lg px-3 py-2.5 text-sm text-[#1d1d1f] outline-none placeholder:text-[#6e6e73] focus:border-[#0066cc] ${invalid && attempted ? 'border-red-500' : 'border-[#b8b8be]'}`;
  const shownError = (key) => attempted && errors[key] ? <p className="mt-1 text-[11px] text-red-400">{errors[key]}</p> : null;

  return (
    <form onSubmit={submit} onBlurCapture={() => setAttempted(true)} noValidate className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-6">
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white">{editing ? 'Editar template Meta' : 'Novo template Meta'}</h3>
            <p className="text-xs text-slate-400 mt-1">{editing ? 'Altere o conteúdo e envie para a Meta revisar. Nome e idioma não podem ser alterados.' : 'Configure a mensagem e revise a prévia antes de enviar para análise. O rascunho fica salvo nesta aba se você navegar para outra tela.'}</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800" aria-label="Fechar formulário"><X size={18} /></button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <FieldLabel htmlFor="template-category">Categoria *</FieldLabel>
            <select id="template-category" value={draft.category} onChange={(event) => update('category', event.target.value)} disabled={editing && status === 'APPROVED'} className={`${inputClass(Boolean(errors.category))} disabled:opacity-60`}>
              <option value="MARKETING">MARKETING</option><option value="UTILITY">UTILITY (Utilidade)</option><option value="AUTHENTICATION">AUTHENTICATION (Autenticação)</option>
            </select>
            {editing && status === 'APPROVED' && <p className="mt-1 text-[11px] text-slate-500">A Meta não permite mudar a categoria de um template aprovado.</p>}
          </div>
          <div>
            <FieldLabel htmlFor="template-name" right={<Counter value={draft.name} limit={512} />}>Nome do modelo *</FieldLabel>
            <input id="template-name" value={draft.name} onChange={(event) => update('name', normalizeTemplateName(event.target.value))} disabled={editing} placeholder="ex: aviso_boleto_05" className={`${inputClass(Boolean(errors.name))} font-mono disabled:opacity-60`} autoComplete="off" spellCheck={false} />
            <p className="mt-1 text-[11px] text-slate-500">{editing ? 'O nome não pode ser alterado depois da criação.' : 'Somente letras minúsculas, números e _. Espaços e acentos são convertidos automaticamente.'}</p>
            {shownError('name')}
          </div>
          <div>
            <FieldLabel htmlFor="template-language">Idioma *</FieldLabel>
            <select id="template-language" value={draft.language} onChange={(event) => update('language', event.target.value)} disabled={editing} className={`${inputClass(Boolean(errors.language))} disabled:opacity-60`}>
              {orderedLanguages.map(([code, label]) => <option value={code} key={code}>{label} · {code}</option>)}
            </select>
          </div>
        </div>

        <section className="rounded-xl border border-slate-800 bg-slate-900/30 p-4 space-y-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Cabeçalho (opcional)</h4>
          <div className="max-w-sm">
            <FieldLabel htmlFor="template-header-type">Tipo</FieldLabel>
            <select id="template-header-type" value={draft.headerType} onChange={(event) => update('headerType', event.target.value)} className={inputClass()}>
              <option value="none">Nenhum</option><option value="text">Texto</option><option value="media">Mídia</option>
            </select>
          </div>
          {draft.headerType === 'text' && <div>
            <FieldLabel htmlFor="template-header-text" right={<Counter value={draft.headerText} limit={60} />}>Texto do cabeçalho</FieldLabel>
            <input id="template-header-text" value={draft.headerText} onChange={(event) => update('headerText', event.target.value)} className={inputClass(Boolean(errors.headerText))} />
            <p className="mt-1 text-[11px] text-slate-500">Variáveis não são permitidas no cabeçalho de texto.</p>{shownError('headerText')}
          </div>}
          {draft.headerType === 'media' && <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <FieldLabel htmlFor="template-header-format">Tipo de mídia</FieldLabel>
              <select id="template-header-format" value={draft.headerFormat} onChange={(event) => update('headerFormat', event.target.value)} className={inputClass()}>
                <option value="IMAGE">Imagem</option><option value="VIDEO">Vídeo</option><option value="DOCUMENT">Documento</option><option value="LOCATION">Localização</option>
              </select>
            </div>
            {draft.headerFormat !== 'LOCATION' && <div>
              <FieldLabel htmlFor="template-header-handle">URL pública da mídia de exemplo *</FieldLabel>
              <input id="template-header-handle" value={draft.headerHandle} onChange={(event) => update('headerHandle', event.target.value)} className={inputClass(Boolean(errors.headerHandle))} placeholder="https://exemplo.com/amostra.jpg" />
              {shownError('headerHandle')}
            </div>}
              {draft.headerFormat !== 'LOCATION' && <p className="md:col-span-2 text-[11px] text-slate-500">Use uma URL pública e acessível da mídia. A Zernio fará o upload de amostra para a Meta durante a criação do template.</p>}
          </div>}
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/30 p-4 space-y-3">
          <FieldLabel htmlFor="template-body" right={<Counter value={draft.body} limit={1024} />}>Corpo da mensagem *</FieldLabel>
          <textarea id="template-body" value={draft.body} onChange={(event) => update('body', event.target.value)} rows={6} className={`${inputClass(Boolean(errors.body))} resize-y leading-relaxed`} placeholder="Olá {{1}}, sua mensagem..." />
          {shownError('body')}
          {variables.length > 0 && <div className="rounded-lg border border-indigo-500/20 bg-indigo-500/5 p-3 space-y-3">
            <div><h5 className="text-xs font-bold text-indigo-200">Exemplos para análise da Meta</h5><p className="text-[11px] text-slate-500 mt-1">A Meta exige um exemplo real para cada variável do corpo.</p></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {variables.map((variable) => <div key={variable}>
                <FieldLabel htmlFor={`variable-example-${variable}`} right={<Counter value={draft.examples[variable] || ''} limit={60} />}>Exemplo da variável {`{{${variable}}}`}</FieldLabel>
                <input id={`variable-example-${variable}`} value={draft.examples[variable] || ''} onChange={(event) => setDraft((current) => ({ ...current, examples: { ...current.examples, [variable]: event.target.value } }))} className={inputClass(Boolean(errors.examples))} />
              </div>)}
            </div>
            {shownError('examples')}
          </div>}
        </section>

        <div>
          <FieldLabel htmlFor="template-footer" right={<Counter value={draft.footer} limit={60} />}>Rodapé (opcional)</FieldLabel>
          <input id="template-footer" value={draft.footer} onChange={(event) => update('footer', event.target.value)} className={inputClass(Boolean(errors.footer))} />
          {shownError('footer')}
        </div>

        <section className="rounded-xl border border-slate-800 bg-slate-900/30 p-4 space-y-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Botões interativos (opcional)</h4>
          <div className="max-w-sm">
            <FieldLabel htmlFor="template-button-mode">Tipo de botão</FieldLabel>
            <select id="template-button-mode" value={draft.buttonMode} onChange={(event) => update('buttonMode', event.target.value)} className={inputClass()}>
              <option value="none">Nenhum</option><option value="cta">Chamada para ação (CTA)</option><option value="quick">Respostas rápidas</option>
            </select>
          </div>
          {draft.buttonMode === 'quick' && <div className="space-y-3">
            {draft.quickReplies.map((reply, index) => <div key={index}>
              <FieldLabel htmlFor={`quick-reply-${index}`} right={<div className="flex items-center gap-2"><Counter value={reply} limit={25} />{draft.quickReplies.length > 1 && <button type="button" onClick={() => update('quickReplies', draft.quickReplies.filter((_item, i) => i !== index))} className="text-slate-500 hover:text-red-400"><X size={14} /></button>}</div>}>Resposta rápida {index + 1}</FieldLabel>
              <input id={`quick-reply-${index}`} value={reply} onChange={(event) => setQuickReply(index, event.target.value)} className={inputClass(Boolean(errors.quickReplies))} />
            </div>)}
            {draft.quickReplies.length < 3 && <button type="button" onClick={() => update('quickReplies', [...draft.quickReplies, ''])} className="text-xs font-semibold text-indigo-300 hover:text-indigo-200">+ Adicionar botão</button>}
            {shownError('quickReplies')}
          </div>}
          {draft.buttonMode === 'cta' && <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {['phone', 'website'].map((type) => <label key={type} className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">
                <input type="checkbox" checked={draft.ctaTypes.includes(type)} onChange={() => toggleCtaType(type)} />{type === 'phone' ? 'Telefone' : 'Site'}
              </label>)}
            </div>
            {draft.ctaTypes.includes('phone') && <div className="grid grid-cols-1 md:grid-cols-[1fr_130px_1fr] gap-3 rounded-lg border border-slate-800 p-3">
              <div><FieldLabel htmlFor="cta-phone-label" right={<Counter value={draft.phoneLabel} limit={25} />}>Texto do botão</FieldLabel><input id="cta-phone-label" value={draft.phoneLabel} onChange={(event) => update('phoneLabel', event.target.value)} className={inputClass(Boolean(errors.phoneLabel))} />{shownError('phoneLabel')}</div>
              <div><FieldLabel htmlFor="cta-country-code">Código país</FieldLabel><input id="cta-country-code" value={draft.countryCode} onChange={(event) => update('countryCode', event.target.value)} className={inputClass(Boolean(errors.phoneNumber))} placeholder="+55" /></div>
              <div><FieldLabel htmlFor="cta-phone-number">Número</FieldLabel><input id="cta-phone-number" value={draft.phoneNumber} onChange={(event) => update('phoneNumber', event.target.value.replace(/\D/g, ''))} className={inputClass(Boolean(errors.phoneNumber))} placeholder="11999998888" />{shownError('phoneNumber')}</div>
            </div>}
            {draft.ctaTypes.includes('website') && <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-lg border border-slate-800 p-3">
              <div><FieldLabel htmlFor="cta-site-label" right={<Counter value={draft.websiteLabel} limit={25} />}>Texto do botão</FieldLabel><input id="cta-site-label" value={draft.websiteLabel} onChange={(event) => update('websiteLabel', event.target.value)} className={inputClass(Boolean(errors.websiteLabel))} placeholder="Pagar com PIX" />{shownError('websiteLabel')}</div>
              <div><FieldLabel htmlFor="cta-site-mode">Tipo de URL</FieldLabel><select id="cta-site-mode" value={draft.websiteMode} onChange={(event) => changeWebsiteMode(event.target.value)} className={inputClass()}><option value="static">Estática</option><option value="dynamic">Dinâmica</option></select></div>
              <div className="md:col-span-2">
                <FieldLabel htmlFor="cta-site-url" right={<Counter value={draft.websiteUrl} limit={2000} />}>URL do site</FieldLabel>
                <input id="cta-site-url" value={draft.websiteUrl} onChange={(event) => update('websiteUrl', event.target.value)} className={`${inputClass(Boolean(errors.websiteUrl))} font-mono text-xs`} placeholder={draft.websiteMode === 'dynamic' ? DEFAULT_PAYMENT_URL : 'https://exemplo.com'} spellCheck={false} />
                {draft.websiteMode === 'dynamic'
                  ? <p className="mt-1 text-[11px] text-slate-500">A variável <span className="rounded bg-indigo-500/20 px-1 font-mono font-bold text-indigo-200">{'{{1}}'}</span> é trocada pelo código do link em cada envio. No link de pagamento, é o código da cobrança.</p>
                  : <p className="mt-1 text-[11px] text-slate-500">Endereço fixo, igual para todos os envios.</p>}
                {draft.websiteUrl.trim() !== DEFAULT_PAYMENT_URL && <button type="button" onClick={() => { update('websiteUrl', DEFAULT_PAYMENT_URL); update('websiteMode', 'dynamic'); }} className="mt-1 text-[11px] font-semibold text-indigo-300 hover:text-indigo-200">Usar URL de pagamento padrão</button>}
                {shownError('websiteUrl')}
              </div>
              {draft.websiteMode === 'dynamic' && <div className="md:col-span-2">
                <FieldLabel htmlFor="cta-site-example">Exemplo do trecho dinâmico</FieldLabel>
                <input id="cta-site-example" value={draft.websiteExample} onChange={(event) => update('websiteExample', event.target.value)} className={`${inputClass(Boolean(errors.websiteExample))} font-mono text-xs`} placeholder={DEFAULT_PAYMENT_EXAMPLE} spellCheck={false} />
                <p className="mt-1 text-[11px] text-slate-500">Informe só o trecho que substitui <span className="font-mono">{'{{1}}'}</span>, não a URL inteira. A Meta usa esse valor apenas na revisão.</p>
                {draft.websiteUrl.includes('{{1}}') && draft.websiteExample.trim() && <p className="mt-1 break-all rounded-lg border border-slate-800 bg-slate-900/60 p-2 font-mono text-[10px] text-slate-400">Exemplo do botão: {draft.websiteUrl.replace('{{1}}', draft.websiteExample.trim())}</p>}
                {shownError('websiteExample')}
              </div>}
            </div>}
            {shownError('cta')}
          </div>}
        </section>

        <p className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-[11px] text-slate-400">{editing
          ? 'Ao salvar, a Meta reavalia o template automaticamente. Templates aprovados aceitam 1 edição a cada 24 horas e até 10 edições em 30 dias; rejeitados e pausados podem ser editados sem esse limite.'
          : 'Depois que a Meta aprovar o template, você poderá selecioná-lo para lembretes de cobrança ou confirmações de pagamento e associar cada variável aos dados correspondentes.'}</p>

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 pt-4">
          {!formIsValid && <p className="mr-auto self-center text-[11px] text-slate-500">Preencha os campos obrigatórios e corrija os limites para enviar.</p>}
          <button type="button" onClick={onCancel} disabled={busy} className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50">Cancelar</button>
          <button type="submit" disabled={busy || !formIsValid} className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"><Send size={15} />{busy ? (editing ? 'Salvando...' : 'Enviando...') : (editing ? 'Salvar e enviar para análise' : 'Enviar para Análise')}</button>
        </div>
      </div>

      <aside className="apple-dark-preview h-fit xl:sticky xl:top-4">
        <div className="mx-auto max-w-[290px] rounded-[2rem] border-[7px] border-slate-700 bg-slate-950 p-2 shadow-2xl">
          <div className="mx-auto mb-3 h-4 w-20 rounded-full bg-slate-700" />
          <div className="overflow-hidden rounded-[1.25rem] bg-[#efeae2] min-h-[420px]">
            <div className="flex items-center gap-2 bg-[#075e54] px-3 py-3 text-white"><div className="h-8 w-8 rounded-full bg-white/20 grid place-items-center"><Smartphone size={15} /></div><div><p className="text-xs font-bold">WhatsApp Business</p><p className="text-[9px] text-white/70">Prévia do template</p></div></div>
            <div className="min-h-[365px] bg-[linear-gradient(135deg,#e9e4dc_25%,#e3ddd3_25%,#e3ddd3_50%,#e9e4dc_50%,#e9e4dc_75%,#e3ddd3_75%)] bg-[length:22px_22px] p-3 flex flex-col justify-end">
              <div className="max-w-[95%] rounded-xl rounded-tl-sm bg-white p-3 shadow-sm text-[12px] text-slate-800 whitespace-pre-wrap break-words">
                {draft.headerType === 'text' && <p className="mb-2 font-bold">{draft.headerText || 'Cabeçalho'}</p>}
                {draft.headerType === 'media' && draft.headerFormat !== 'LOCATION' && <div className="mb-2 h-24 rounded-md bg-slate-200 grid place-items-center text-[10px] uppercase text-slate-500">{draft.headerFormat} de exemplo</div>}
                {draft.headerType === 'media' && draft.headerFormat === 'LOCATION' && <div className="mb-2 h-24 rounded-md bg-emerald-100 grid place-items-center text-[10px] text-emerald-700">Localização</div>}
                <p>{previewBody || 'O corpo da mensagem aparecerá aqui.'}</p>
                {draft.footer && <p className="mt-2 text-[10px] text-slate-500">{draft.footer}</p>}
                <p className="mt-1 text-right text-[9px] text-slate-400">09:41 ✓✓</p>
              </div>
              {draft.buttonMode === 'quick' && draft.quickReplies.filter(Boolean).map((reply, index) => <div key={index} className="mt-1 rounded-lg bg-white py-2 text-center text-[11px] font-semibold text-blue-600 shadow-sm">{reply || `Resposta ${index + 1}`}</div>)}
              {draft.buttonMode === 'cta' && draft.ctaTypes.includes('phone') && <div className="mt-1 rounded-lg bg-white py-2 text-center text-[11px] font-semibold text-blue-600 shadow-sm">☎ {draft.phoneLabel || 'Ligar'} · {previewPhone || 'telefone'}</div>}
              {draft.buttonMode === 'cta' && draft.ctaTypes.includes('website') && <div className="mt-1 rounded-lg bg-white py-2 text-center text-[11px] font-semibold text-blue-600 shadow-sm">↗ {draft.websiteLabel || 'Abrir site'}</div>}
            </div>
          </div>
        </div>
      </aside>
    </form>
  );
}

const ZernioTemplatesCard = () => {
  const { profile } = useAuth();
  const { confirm } = useConfirm();
  const [templates, setTemplates] = useState([]);
  const [channel, setChannel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [selection, setSelection] = useState(null);
  const [variableMapping, setVariableMapping] = useState([]);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const draftStorageKey = profile?.id ? `sga-zernio-template-draft-${profile.id}` : null;

  // O formulário abre como popup: trava o scroll da página e permite fechar
  // com Esc ou clicando fora, como os demais modais do SGA.
  useEffect(() => {
    if (!showForm) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) {
        setShowForm(false);
        setEditingTemplate(null);
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [showForm, busy]);

  const invoke = useCallback(async (action, payload = {}) => {
    switch (action) {
      case 'list':
        return api.get('/whatsapp/templates');
      case 'create_template':
        return api.post('/whatsapp/templates', payload);
      case 'update_template': {
        const { templateId, ...rest } = payload;
        return api.put(`/whatsapp/templates/${templateId}`, rest);
      }
      case 'delete_template':
        return api.delete(`/whatsapp/templates/${payload.templateId}`);
      case 'set_default':
        return api.post('/whatsapp/templates/default', payload);
      case 'remove_usage':
        return api.delete(`/whatsapp/templates/${payload.templateId}/usage/${encodeURIComponent(payload.purpose)}`);
      case 'save_charge_order':
        return api.post('/whatsapp/templates/charge-order', payload);
      default:
        throw new Error(`Ação WhatsApp não suportada: ${action}`);
    }
  }, []);

  const refresh = useCallback(async (showNotice = false) => {
    setBusy(true);
    setErrorMessage('');
    if (showNotice) setNotice('');
    try {
      const data = await invoke('list');
      setTemplates(data.templates || []);
      if (data.channel) setChannel(data.channel);
      if (showNotice) setNotice('Status dos templates sincronizado com a Meta.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
      setLoading(false);
    }
  }, [invoke]);

  useEffect(() => { refresh(); }, [refresh]);

  const saveTemplate = async (payload) => {
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      if (editingTemplate) {
        const data = await invoke('update_template', { templateId: editingTemplate.id, ...payload });
        setTemplates(data.templates || []);
        if (data.channel) setChannel(data.channel);
        setShowForm(false);
        setEditingTemplate(null);
        setNotice(data.message || 'Template enviado para análise da Meta.');
      } else {
        const data = await invoke('create_template', payload);
        setTemplates((current) => [data.template, ...current.filter((item) => item.id !== data.template.id)]);
        if (data.channel) setChannel(data.channel);
        if (draftStorageKey) {
          try { sessionStorage.removeItem(draftStorageKey); } catch {}
        }
        setShowForm(false);
        setNotice(`Template ${data.template.name} enviado à Meta com status ${data.template.status}.`);
      }
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteTemplate = async (template) => {
    const confirmed = await confirm({
      title: 'Excluir template da Meta',
      message: `Excluir o template "${template.name}" (${template.language})?\n\nO template será removido da Meta e não poderá mais ser usado. O histórico de envios é preservado.`,
      confirmLabel: 'Excluir template',
    });
    if (!confirmed) return;
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const data = await invoke('delete_template', { templateId: template.id });
      setTemplates(data.templates || []);
      if (data.channel) setChannel(data.channel);
      setNotice(data.message || 'Template excluído.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const openEditor = (template) => {
    setEditingTemplate(template);
    setShowForm(true);
    setErrorMessage('');
    setNotice('');
  };

  const configureDefault = (template, purpose) => {
    const slots = getTemplateParameterSlots(template.components || []);
    const availableFields = usageFields[purpose];
    const existing = template.usages?.find((usage) => usage.purpose === purpose)?.variable_mapping || [];
    const hasPayToken = availableFields.some(([value]) => value === 'payment_token');
    const textFields = availableFields.filter(([value]) => value !== 'payment_token');
    let textIndex = 0;
    const mapping = slots.map((slot) => {
      const savedField = existing.find((item) => Number(item.position) === slot.position)?.field;
      if (availableFields.some(([value]) => value === savedField)) return { position: slot.position, field: savedField };
      // O trecho dinamico do botao de URL recebe o token do link curto /pagar/<token>.
      if (slot.kind === 'button' && hasPayToken) return { position: slot.position, field: 'payment_token' };
      const field = textFields[textIndex % textFields.length][0];
      textIndex += 1;
      return { position: slot.position, field };
    });
    setSelection({ template, purpose, slots });
    setVariableMapping(mapping);
    setErrorMessage('');
    setNotice('');
  };

  const setDefault = async () => {
    if (!selection) return;
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const data = await invoke('set_default', {
        templateId: selection.template.id,
        purpose: selection.purpose,
        variableMapping,
      });
      setTemplates(data.templates || []);
      setSelection(null);
      setNotice(selection.purpose === 'charge'
        ? 'Template adicionado à sequência de lembretes.'
        : selection.purpose === 'payment_confirmation'
        ? 'Template aprovado selecionado para as confirmações de pagamento.'
        : 'Template configurado como mensagem avulsa.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const removeUsage = async (template, purpose) => {
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const data = await invoke('remove_usage', {
        templateId: template.id,
        purpose,
      });
      setTemplates(data.templates || []);
      setNotice(purpose === 'avulso'
        ? 'Template removido da categoria de mensagens avulsas.'
        : 'Classificação do template removida.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const [categoryFilter, setCategoryFilter] = useState('all');

  const chargeSequence = useMemo(() => templates
    .map((template) => ({
      template,
      usage: template.usages?.find((usage) => usage.purpose === 'charge' && usage.is_default),
    }))
    .filter((item) => item.usage)
    .sort((a, b) => Number(a.usage.reminder_order || 1) - Number(b.usage.reminder_order || 1)), [templates]);

  // Templates apagados na Meta ficam no banco apenas como historico: nao
  // entram na lista de escolha nem na sequencia de lembretes.
  const visibleTemplates = useMemo(() => templates.filter((template) => {
    const status = String(template.status || '').toUpperCase();
    return status !== 'DELETED' && status !== 'PENDING_DELETION';
  }), [templates]);

  const filteredTemplates = useMemo(() => {
    return visibleTemplates.filter((template) => {
      if (categoryFilter === 'all') return true;
      if (categoryFilter === 'charge') {
        return template.usages?.some((u) => u.purpose === 'charge' && u.is_default);
      }
      if (categoryFilter === 'payment_confirmation') {
        return template.usages?.some((u) => u.purpose === 'payment_confirmation' && u.is_default);
      }
      if (categoryFilter === 'avulso') {
        return template.usages?.some((u) => u.purpose === 'avulso' && u.is_default);
      }
      return true;
    });
  }, [visibleTemplates, categoryFilter]);

  const hiddenTemplates = templates.length - visibleTemplates.length;

  const saveChargeSequence = async (templateIds) => {
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const data = await invoke('save_charge_order', { templateIds });
      setTemplates(data.templates || []);
      setNotice(templateIds.length
        ? 'Sequência de lembretes salva. Os templates serão enviados na ordem definida e a sequência se repetirá até o pagamento ou a expiração do PIX.'
        : 'Todos os templates foram removidos da sequência de lembretes.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const moveChargeTemplate = (index, direction) => {
    const next = [...chargeSequence];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    saveChargeSequence(next.map((item) => item.template.id));
  };

  const closeTemplateForm = ({ discardDraft = false } = {}) => {
    if (discardDraft && !editingTemplate && draftStorageKey) {
      try { sessionStorage.removeItem(draftStorageKey); } catch {}
    }
    setShowForm(false);
    setEditingTemplate(null);
  };

  if (loading) return <div className="bg-card border border-slate-700 rounded-xl p-6 flex justify-center"><Loader2 className="animate-spin text-accent" size={24} /></div>;

  return (
    <section className="bg-card border border-slate-700 rounded-xl p-6 shadow-lg space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-slate-200 uppercase tracking-widest flex items-center gap-2"><FileText size={17} className="text-indigo-400" /> Templates Meta para WhatsApp</h2>
          <p className="text-xs text-slate-400 mt-2">Crie os modelos, acompanhe a análise da Meta e escolha templates aprovados para cobranças e confirmações de pagamento.</p>
          {channel ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/40 px-3 py-2 text-xs">
              <span className="font-bold uppercase tracking-wide text-slate-200">{channel.providerLabel}</span>
              <span className="text-slate-400">{channel.label}</span>
              {channel.phoneNumber && <span className="font-mono text-slate-500">{channel.phoneNumber}</span>}
              <Link to="/configuracoes" className="ml-auto font-semibold text-indigo-300 hover:text-indigo-200">Trocar canal</Link>
            </div>
          ) : (
            <p className="mt-3 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg p-3">
              Nenhum canal de WhatsApp conectado.{' '}
              <Link to="/configuracoes" className="font-semibold underline">Conecte a Zernio ou a Meta em Configurações</Link>{' '}
              para gerenciar os templates.
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => refresh(true)} disabled={busy} className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-semibold flex items-center gap-2"><RefreshCw size={15} className={busy ? 'animate-spin' : ''} />Atualizar</button>
          <button type="button" onClick={() => { setEditingTemplate(null); setErrorMessage(''); setNotice(''); setShowForm(true); }} className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-2"><Plus size={15} />Novo Template</button>
        </div>
      </div>

      {showForm && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/70 p-4 sm:p-6"
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) closeTemplateForm(); }}
        >
          <div
            className="mx-auto flex min-h-full max-w-6xl items-center justify-center"
            onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) closeTemplateForm(); }}
          >
            <div className="w-full rounded-2xl border border-slate-700 bg-slate-950 p-4 shadow-2xl md:p-6">
              <TemplateForm
                key={editingTemplate ? `edit-${editingTemplate.id}` : 'create'}
                busy={busy}
                storageKey={editingTemplate ? null : draftStorageKey}
                initialDraft={editingTemplate ? draftFromTemplate(editingTemplate) : null}
                editing={Boolean(editingTemplate)}
                status={editingTemplate ? String(editingTemplate.status || '').toUpperCase() : ''}
                onClose={() => closeTemplateForm()}
                onCancel={() => closeTemplateForm({ discardDraft: true })}
                onSubmit={saveTemplate}
              />
            </div>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-4 space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-300">Como funcionam os templates</h3>
        <p className="text-xs text-slate-400">Adicione vários templates aprovados aos lembretes, ordene a sequência e associe as variáveis aos dados do SGA. A sequência se repete até o pagamento ou a expiração do PIX.</p>
      </div>

      <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-4">
        <div className="mb-3 flex items-center justify-between gap-3"><div><h3 className="text-xs font-bold uppercase tracking-wide text-indigo-200">Sequência de lembretes</h3><p className="mt-1 text-[11px] text-slate-400">Cada novo lembrete usa o próximo modelo. Depois do último, a sequência recomeça.</p></div><span className="rounded-full bg-indigo-500/10 px-2 py-1 text-[10px] font-bold text-indigo-200">{chargeSequence.length} selecionado(s)</span></div>
        {chargeSequence.length ? <ol className="space-y-2">{chargeSequence.map(({ template }, index) => <li key={template.id} className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-indigo-500/15 text-xs font-black text-indigo-200">{index + 1}</span>
          <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-200">{template.name}<span className="ml-2 text-[10px] font-normal text-slate-500">{template.language}</span></span>
          <button type="button" disabled={busy || index === 0} onClick={() => moveChargeTemplate(index, -1)} className="rounded p-1.5 text-slate-400 hover:bg-slate-800 disabled:opacity-30" title="Mover para cima" aria-label={`Mover ${template.name} para cima`}><ArrowUp size={14} /></button>
          <button type="button" disabled={busy || index === chargeSequence.length - 1} onClick={() => moveChargeTemplate(index, 1)} className="rounded p-1.5 text-slate-400 hover:bg-slate-800 disabled:opacity-30" title="Mover para baixo" aria-label={`Mover ${template.name} para baixo`}><ArrowDown size={14} /></button>
          <button type="button" disabled={busy} onClick={() => saveChargeSequence(chargeSequence.filter((item) => item.template.id !== template.id).map((item) => item.template.id))} className="rounded p-1.5 text-red-300 hover:bg-red-500/10 disabled:opacity-30" title="Remover da sequência" aria-label={`Remover ${template.name} da sequência`}><Trash2 size={14} /></button>
        </li>)}</ol> : <p className="rounded-lg border border-dashed border-slate-700 px-3 py-4 text-center text-xs text-slate-500">Adicione templates aprovados usando o botão “Usar em lembretes”.</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/70 pb-3">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 mr-2">Filtrar por Categoria:</span>
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
            categoryFilter === 'all'
              ? 'bg-indigo-600 !text-white shadow-sm'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900 border border-slate-200'
          }`}
        >
          Todos ({visibleTemplates.length})
        </button>
        <button
          type="button"
          onClick={() => setCategoryFilter('charge')}
          className={`rounded-lg px-3 py-1 text-xs font-bold transition flex items-center gap-1.5 ${
            categoryFilter === 'charge'
              ? 'bg-indigo-600 !text-white shadow-sm'
              : 'bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 hover:text-indigo-900 border border-indigo-200/70'
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${categoryFilter === 'charge' ? 'bg-white' : 'bg-indigo-500'}`} />
          Lembretes ({visibleTemplates.filter(t => t.usages?.some(u => u.purpose === 'charge' && u.is_default)).length})
        </button>
        <button
          type="button"
          onClick={() => setCategoryFilter('payment_confirmation')}
          className={`rounded-lg px-3 py-1 text-xs font-bold transition flex items-center gap-1.5 ${
            categoryFilter === 'payment_confirmation'
              ? 'bg-sky-600 !text-white shadow-sm'
              : 'bg-sky-50/70 text-sky-700 hover:bg-sky-100 hover:text-sky-900 border border-sky-200/70'
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${categoryFilter === 'payment_confirmation' ? 'bg-white' : 'bg-sky-500'}`} />
          Pagamentos ({visibleTemplates.filter(t => t.usages?.some(u => u.purpose === 'payment_confirmation' && u.is_default)).length})
        </button>
        <button
          type="button"
          onClick={() => setCategoryFilter('avulso')}
          className={`rounded-lg px-3 py-1 text-xs font-bold transition flex items-center gap-1.5 ${
            categoryFilter === 'avulso'
              ? 'bg-emerald-600 !text-white shadow-sm'
              : 'bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-900 border border-emerald-200/70'
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${categoryFilter === 'avulso' ? 'bg-white' : 'bg-emerald-500'}`} />
          Avulsos ({visibleTemplates.filter(t => t.usages?.some(u => u.purpose === 'avulso' && u.is_default)).length})
        </button>
      </div>

      {filteredTemplates.length > 0 ? <div className="space-y-2">
        {filteredTemplates.map((template) => {
          const status = String(template.status || 'PENDING').toUpperCase();
          const chargeUsage = template.usages?.find((usage) => usage.purpose === 'charge' && usage.is_default);
          const isChargeTemplate = Boolean(chargeUsage);
          const isPaymentTemplate = template.usages?.some((usage) => usage.purpose === 'payment_confirmation' && usage.is_default) || false;
          const isAvulsoTemplate = template.usages?.some((usage) => usage.purpose === 'avulso' && usage.is_default) || false;
          const urlButton = template.provider === 'meta' ? getUrlButton(template) : null;
          return <article key={template.id} className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-lg border border-slate-800 p-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-white">{template.name}</span>
                <span className="text-[10px] text-slate-400 font-mono">{template.language}</span>
                <span className={`text-[10px] uppercase font-bold border rounded-full px-2 py-0.5 ${statusStyles[status] || statusStyles.PENDING}`}>{status}</span>
                {isChargeTemplate && <span className="inline-flex items-center rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-indigo-200">Lembrete {chargeUsage.reminder_order || 1}º</span>}
                {isPaymentTemplate && <span className="inline-flex items-center rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-200">Confirmação de pagamento</span>}
                {isAvulsoTemplate && <span className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">Mensagem Avulsa</span>}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">{template.category}{template.rejection_reason ? ` · ${template.rejection_reason}` : ''}</p>
              {urlButton?.needsFix && <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300"><AlertCircle size={12} /> O botão de URL está com endereço inválido. Corrija em “Editar template”.</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {status === 'APPROVED' && <>
                <button type="button" onClick={() => configureDefault(template, 'charge')} disabled={busy} className={`shrink-0 px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 disabled:opacity-40 ${isChargeTemplate ? 'bg-indigo-600 text-white' : 'bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-300'}`}>
                  {isChargeTemplate && <CheckCircle2 size={14} />}{isChargeTemplate ? `Editar lembrete ${chargeUsage.reminder_order || 1}º` : 'Usar em lembretes'}
                </button>
                <button type="button" onClick={() => configureDefault(template, 'payment_confirmation')} disabled={busy} className={`shrink-0 px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 disabled:opacity-40 ${isPaymentTemplate ? 'bg-sky-600 text-white' : 'bg-sky-600/10 hover:bg-sky-600/20 text-sky-300'}`}>
                  {isPaymentTemplate && <CheckCircle2 size={14} />}{isPaymentTemplate ? 'Confirmação selecionada' : 'Usar em confirmações'}
                </button>
                {isAvulsoTemplate ? (
                  <button type="button" onClick={() => removeUsage(template, 'avulso')} disabled={busy} className="shrink-0 px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40" title="Clique para remover da categoria de mensagens avulsas">
                    <CheckCircle2 size={14} /> Avulso (ativo)
                  </button>
                ) : (
                  <button type="button" onClick={() => configureDefault(template, 'avulso')} disabled={busy} className="shrink-0 px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-300 disabled:opacity-40" title="Usar este template para mensagens e agendamentos avulsos">
                    Usar como avulso
                  </button>
                )}
              </>}
              {template.provider === 'meta' && EDITABLE_BUTTON_STATUSES.has(status) && (
                <button
                  type="button"
                  onClick={() => openEditor(template)}
                  disabled={busy}
                  title={`Editar o template ${template.name}`}
                  className={`shrink-0 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-40 ${urlButton?.needsFix ? 'border-amber-500/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20' : 'border-slate-700 bg-slate-800/60 text-slate-200 hover:bg-slate-800'}`}
                >
                  <Pencil size={14} className="inline" /> Editar template
                </button>
              )}
              {status !== 'DELETED' && status !== 'PENDING_DELETION' && (
                <button
                  type="button"
                  onClick={() => deleteTemplate(template)}
                  disabled={busy}
                  title={`Excluir ${template.name}`}
                  aria-label={`Excluir ${template.name}`}
                  className="shrink-0 rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/15 disabled:opacity-40"
                >
                  <Trash2 size={14} className="inline" /> Excluir
                </button>
              )}
            </div>
          </article>;
        })}
      </div> : <div className="flex items-start gap-3 text-xs text-slate-500 bg-slate-900/40 border border-slate-800 rounded-lg p-3"><AlertCircle size={16} className="shrink-0" />Nenhum template encontrado neste canal. Clique em “Novo Template” para criar o primeiro.</div>}

      {hiddenTemplates > 0 && <p className="text-[11px] text-slate-500">
        {hiddenTemplates} template(s) apagado(s) na Meta não aparecem mais na lista. Eles continuam no histórico de envios.
      </p>}

      {selection && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setSelection(null); }}>
        <form onSubmit={(event) => { event.preventDefault(); setDefault(); }} className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-5 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-white">Configurar uso do template</h3>
              <div className="mt-1 flex flex-wrap items-center gap-2"><p className="text-xs text-slate-400">{selection.template.name}</p><span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${selection.purpose === 'charge' ? 'border-indigo-400/30 bg-indigo-500/10 text-indigo-200' : selection.purpose === 'payment_confirmation' ? 'border-sky-400/30 bg-sky-500/10 text-sky-200' : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'}`}>{selection.purpose === 'charge' ? 'Lembrete de cobrança' : selection.purpose === 'payment_confirmation' ? 'Confirmação de pagamento' : 'Mensagem avulsa'}</span></div>
            </div>
            <button type="button" onClick={() => setSelection(null)} disabled={busy} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Fechar"><X size={18} /></button>
          </div>
          <p className="mt-4 text-xs text-slate-400">Associe cada variável do template a uma informação do SGA. O mapeamento define os valores enviados em cada mensagem.</p>
          <div className="mt-4 grid gap-5 lg:grid-cols-2 lg:items-start">
            <div>
              <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-300">Associação das variáveis</h4>
              {selection.slots.length ? <div className="space-y-3">{selection.slots.map((slot, index) => <label key={`${slot.position}-${slot.label}`} className="block rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                <span className="mb-2 block text-xs font-semibold text-slate-300"><span className="mr-1 rounded bg-indigo-500/20 px-1 font-mono text-indigo-200">{`{{${slot.variable}}}`}</span>{slot.label}</span>
                <select value={variableMapping[index]?.field || ''} onChange={(event) => setVariableMapping((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, field: event.target.value } : item))} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white">
                  {usageFields[selection.purpose].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>)}</div> : <p className="rounded-lg border border-slate-800 bg-slate-900 p-3 text-xs text-slate-300">Este template não tem variáveis. Ele será enviado sem parâmetros dinâmicos.</p>}
            </div>
            <TemplateAssociationPreview template={selection.template} />
          </div>
          <p className="mt-4 text-[11px] text-slate-500">{selection.purpose === 'charge' ? 'Este template será incluído na sequência de lembretes. Ajuste a ordem na lista acima.' : selection.purpose === 'payment_confirmation' ? 'Este template será usado nas confirmações de pagamento deste locador.' : 'Este template estará disponível na tela de locatários para mensagens e agendamentos avulsos.'}</p>
          <div className="mt-5 flex justify-end gap-2 border-t border-slate-800 pt-4">
            <button type="button" onClick={() => setSelection(null)} disabled={busy} className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-800">Cancelar</button>
            <button type="submit" disabled={busy || variableMapping.some((item) => !item.field)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-50">{busy ? 'Salvando...' : 'Salvar seleção'}</button>
          </div>
        </form>
      </div>}

      
{(errorMessage || notice) && <p className={`text-xs rounded-lg p-3 ${errorMessage ? 'text-red-300 bg-red-500/10 border border-red-500/20' : 'text-emerald-300 bg-emerald-500/10 border border-emerald-500/20'}`}>{errorMessage || notice}</p>}
    </section>
  );
};

export default ZernioTemplatesCard;
