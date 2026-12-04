import React, { useCallback, useEffect, useState } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, Cloud, Copy, Info, Loader2, MessageCircle, RefreshCw, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { api } from '../services/api';
import { useConfirm } from '../contexts/ConfirmContext';
import { useMetaAlerts } from '../hooks/useMetaAlerts';

const ALERT_TONES = {
  critical: { box: 'border-red-500/30 bg-red-500/10', title: 'text-red-300', icon: AlertOctagon },
  error: { box: 'border-rose-500/30 bg-rose-500/10', title: 'text-rose-300', icon: AlertTriangle },
  warning: { box: 'border-amber-500/30 bg-amber-500/10', title: 'text-amber-300', icon: AlertTriangle },
  info: { box: 'border-sky-500/30 bg-sky-500/10', title: 'text-sky-300', icon: Info },
};

const MetaIntegrationCard = () => {
  const { confirm } = useConfirm();
  const [integration, setIntegration] = useState(null);
  const [callbackUrl, setCallbackUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [pin, setPin] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [webhookVerifyToken, setWebhookVerifyToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [clearingType, setClearingType] = useState(null);
  const { alerts, clearAlert, refresh: refreshAlerts } = useMetaAlerts();

  const invoke = useCallback(async (action, payload = {}) => {
    const data = await api.post('/integrations/meta', { action, ...payload });
    if (action !== 'status' && action !== 'alerts') refreshAlerts();
    return data;
  }, [refreshAlerts]);

  const acknowledgeAlert = async (alert) => {
    const question = alert.bloqueante
      ? 'Confirmar que o problema na Meta foi regularizado? Os lembretes automáticos serão retomados.'
      : 'Marcar este aviso como resolvido? Ele volta a aparecer se a Meta repetir o erro.';
    const ok = await confirm({
      title: 'Confirmar regularização',
      message: question,
      confirmLabel: 'Confirmar',
      tone: 'primary',
    });
    if (!ok) return;
    setClearingType(alert.tipo);
    try {
      await clearAlert(alert.tipo);
      setNotice('Alerta marcado como resolvido.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setClearingType(null);
    }
  };

  useEffect(() => {
    let active = true;
    invoke('status')
      .then((data) => {
        if (!active) return;
        setIntegration(data.integration || null);
        if (data.callbackUrl) setCallbackUrl(data.callbackUrl);
      })
      .catch((error) => {
        if (active) setErrorMessage(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [invoke]);

  const meta = integration?.meta || {};
  const isConnected = meta.status === 'connected';
  const hasToken = Boolean(meta.hasToken);
  const isActiveProvider = integration?.provider === 'meta';

  const saveManualToken = async (event) => {
    event.preventDefault();
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const data = await invoke('validate_manual', {
        accessToken,
        phoneNumberId,
        wabaId,
        appSecret,
        webhookVerifyToken,
      });
      setIntegration(data.integration);
      setAccessToken('');
      setAppSecret('');
      setWebhookVerifyToken('');
      setNotice('Credencial da Meta validada e salva. O canal já está em uso pelo SGA.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const saveWebhookCredentials = async (event) => {
    event.preventDefault();
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const data = await invoke('save_webhook', { appSecret, webhookVerifyToken });
      setIntegration(data.integration);
      setAppSecret('');
      setWebhookVerifyToken('');
      setNotice('Credenciais do webhook da Meta salvas com sucesso.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const generateVerifyToken = () => {
    const bytes = new Uint8Array(12);
    window.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    setWebhookVerifyToken(`sga_meta_${hex}`);
  };

  const refreshStatus = async () => {
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const data = await invoke('refresh');
      setIntegration(data.integration);
      setNotice('Status do canal Meta atualizado.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const registerNumber = async () => {
    if (!/^\d{6}$/.test(pin)) {
      setErrorMessage('Informe o PIN de 6 dígitos da verificação em duas etapas do WhatsApp.');
      return;
    }
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const data = await invoke('register', { pin });
      setIntegration(data.integration);
      setPin('');
      setNotice('Número registrado na Meta com sucesso.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const copyCallbackUrl = async () => {
    if (!callbackUrl) return;
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setErrorMessage('Não foi possível copiar automaticamente. Selecione o texto e copie manualmente.');
    }
  };

  const disconnect = async () => {
    const ok = await confirm({
      title: 'Desconectar canal da Meta',
      message: 'Desconectar o canal da Meta? A credencial será removida do SGA.',
      confirmLabel: 'Desconectar',
    });
    if (!ok) return;
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const data = await invoke('disconnect');
      setIntegration(data.integration);
      setNotice('Canal da Meta desconectado.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const activate = async () => {
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const data = await invoke('activate', { provider: 'meta' });
      setIntegration(data.integration);
      setNotice('A Meta agora é o canal de WhatsApp usado pelo SGA.');
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-card border border-slate-700 rounded-xl p-6 flex justify-center">
        <Loader2 className="animate-spin text-accent" size={24} />
      </div>
    );
  }

  const statusLabel = isConnected
    ? 'WhatsApp conectado à Meta'
    : meta.status === 'valid'
      ? 'Credencial Meta salva, número ainda não registrado'
      : meta.status === 'invalid'
        ? 'O token da Meta não foi aceito'
        : 'WhatsApp ainda não conectado à Meta';

  const statusTone = isConnected
    ? 'border-emerald-500/30 bg-emerald-500/10'
    : meta.status === 'invalid'
      ? 'border-red-500/30 bg-red-500/10'
      : meta.status === 'valid'
        ? 'border-amber-500/30 bg-amber-500/10'
        : 'border-slate-700 bg-slate-900/50';

  return (
    <section className="bg-card border border-slate-700 rounded-xl p-6 shadow-lg space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-slate-200 uppercase tracking-widest flex items-center gap-2">
            <Cloud size={17} className="text-indigo-400" /> Integração Meta · WhatsApp Cloud API
          </h2>
          <p className="text-xs text-slate-400 mt-2">
            Use a API oficial da Meta. O token é validado no servidor e fica cifrado; ele nunca volta para o navegador.
          </p>
        </div>
        {hasToken && (
          <span className={`shrink-0 text-xs font-bold flex items-center gap-1 ${isConnected ? 'text-emerald-400' : meta.status === 'invalid' ? 'text-red-400' : 'text-amber-400'}`}>
            {isConnected ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
            {isConnected ? 'Canal ativo' : meta.status === 'invalid' ? 'Token inválido' : 'Pendente'}
          </span>
        )}
      </div>

      <div className={`flex items-center gap-3 rounded-xl border p-4 ${statusTone}`}>
        {isConnected
          ? <CheckCircle2 className="shrink-0 text-emerald-400" size={22} />
          : meta.status === 'invalid'
            ? <XCircle className="shrink-0 text-red-400" size={22} />
            : <Cloud className="shrink-0 text-slate-400" size={22} />}
        <div className="min-w-0">
          <p className={`text-sm font-bold ${isConnected ? 'text-emerald-300' : meta.status === 'invalid' ? 'text-red-300' : 'text-slate-200'}`}>{statusLabel}</p>
          {isConnected && (
            <p className="mt-1 truncate text-xs text-slate-300">
              {meta.displayPhoneNumber || 'Número não informado'}
              {meta.verifiedName ? ` · ${meta.verifiedName}` : ''}
            </p>
          )}
          {meta.status === 'valid' && (
            <p className="mt-1 text-xs text-slate-400">Registre o número na Meta para habilitá-lo no SGA.</p>
          )}
          {meta.status === 'invalid' && (
            <p className="mt-1 text-xs text-slate-400">Gere um novo token do sistema e salve novamente.</p>
          )}
        </div>
      </div>

      {alerts.length > 0 && (
        <div className="space-y-2 border-t border-slate-800 pt-4">
          <h3 className="text-xs font-bold uppercase tracking-widest text-slate-400">Alertas ativos da Meta</h3>
          {alerts.map((alert) => {
            const tone = ALERT_TONES[alert.severidade] || ALERT_TONES.warning;
            const Icon = tone.icon;
            return (
              <div key={alert.tipo} className={`rounded-xl border p-4 ${tone.box}`}>
                <div className="flex items-start gap-3">
                  <Icon className={`mt-0.5 shrink-0 ${tone.title}`} size={18} />
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-semibold ${tone.title}`}>{alert.titulo}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">{alert.descricao}</p>
                    {alert.detalhe && (
                      <p className="mt-1 break-words text-[11px] text-slate-500">
                        {alert.codigo ? `Código ${alert.codigo}: ` : ''}{alert.detalhe}
                      </p>
                    )}
                    {alert.bloqueante && (
                      <p className="mt-1 text-[11px] font-semibold text-slate-500">
                        Lembretes automáticos pausados até a regularização.
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    {alert.acaoUrl && (
                      <a
                        href={alert.acaoUrl}
                        target={/^https?:/i.test(alert.acaoUrl) ? '_blank' : undefined}
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-indigo-400 hover:underline"
                      >
                        {alert.acaoLabel}
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => acknowledgeAlert(alert)}
                      disabled={clearingType === alert.tipo}
                      className="rounded-lg border border-slate-600 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                    >
                      {clearingType === alert.tipo ? 'Salvando…' : 'Já regularizei'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {callbackUrl && (
        <div className="rounded-xl border border-slate-700 bg-slate-900/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">URL de callback entre a Meta e o SGA</h3>
              <p className="mt-1 text-xs text-slate-400">
                Endereço exclusivo do seu locador para a Meta entregar mensagens recebidas e status de entrega. Informe esta URL e o seu <span className="font-mono">Verify Token</span> em
                <span className="font-mono"> Webhooks</span> no painel do seu App da Meta.
              </p>
            </div>
            <button
              type="button"
              onClick={copyCallbackUrl}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              {copied ? <CheckCircle2 size={14} className="text-emerald-400" /> : <Copy size={14} />}
              {copied ? 'Copiada' : 'Copiar'}
            </button>
          </div>
          <p className="mt-3 break-all rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 font-mono text-[11px] text-slate-300">
            {callbackUrl}
          </p>
        </div>
      )}

      {isConnected && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-700 bg-slate-900/30 p-3">
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Phone Number ID</p>
            <p className="mt-1 font-mono text-xs text-slate-200 break-all">{meta.phoneNumberId || '—'}</p>
          </div>
          <div className="rounded-lg border border-slate-700 bg-slate-900/30 p-3">
            <p className="text-[11px] uppercase tracking-wider text-slate-500">WABA ID</p>
            <p className="mt-1 font-mono text-xs text-slate-200 break-all">{meta.wabaId || '—'}</p>
          </div>
          <div className="rounded-lg border border-slate-700 bg-slate-900/30 p-3">
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Qualidade</p>
            <p className="mt-1 text-xs text-slate-200">{meta.qualityRating || '—'}</p>
          </div>
          <div className="rounded-lg border border-slate-700 bg-slate-900/30 p-3">
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Nome / limite</p>
            <p className="mt-1 text-xs text-slate-200">{meta.nameStatus || '—'} · {meta.messagingLimitTier || '—'}</p>
          </div>
        </div>
      )}

      {isConnected && (
        <div className="border-t border-slate-800 pt-4 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Segredos do Webhook do App da Meta</h3>
            <p className="text-xs text-slate-400 mt-1">
              Informe o App Secret e o Verify Token do seu App na Meta para validar assinaturas e verificações deste locador. Os valores ficam cifrados no servidor.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className={`px-2.5 py-1 rounded-full border ${meta.hasAppSecret ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-300'}`}>
              App Secret: {meta.hasAppSecret ? `Configurado (•••• ${meta.appSecretLast4 || ''})` : 'Não configurado'}
            </span>
            <span className={`px-2.5 py-1 rounded-full border ${meta.hasWebhookVerifyToken ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-300'}`}>
              Verify Token: {meta.hasWebhookVerifyToken ? `Configurado (•••• ${meta.webhookVerifyTokenLast4 || ''})` : 'Não configurado'}
            </span>
          </div>
          <form onSubmit={saveWebhookCredentials} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1" htmlFor="meta-app-secret">
                  App Secret (META_APP_SECRET)
                </label>
                <input
                  id="meta-app-secret"
                  type="password"
                  autoComplete="new-password"
                  spellCheck="false"
                  value={appSecret}
                  onChange={(event) => setAppSecret(event.target.value)}
                  placeholder={meta.hasAppSecret ? `Manter atual (•••• ${meta.appSecretLast4 || ''}) ou informar novo` : 'Chave secreta do App na Meta'}
                  className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2.5 text-white outline-none focus:border-accent font-mono text-sm"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-slate-400" htmlFor="meta-verify-token">
                    Verify Token (META_WEBHOOK_VERIFY_TOKEN)
                  </label>
                  <button
                    type="button"
                    onClick={generateVerifyToken}
                    className="text-[11px] font-semibold text-indigo-400 hover:underline"
                  >
                    Gerar token
                  </button>
                </div>
                <input
                  id="meta-verify-token"
                  type="text"
                  autoComplete="off"
                  spellCheck="false"
                  value={webhookVerifyToken}
                  onChange={(event) => setWebhookVerifyToken(event.target.value)}
                  placeholder={meta.hasWebhookVerifyToken ? `Manter atual (•••• ${meta.webhookVerifyTokenLast4 || ''}) ou informar novo` : 'Token de verificação do Webhook'}
                  className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2.5 text-white outline-none focus:border-accent font-mono text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy || (!appSecret.trim() && !webhookVerifyToken.trim())}
              className="bg-slate-800 hover:bg-slate-700 border border-slate-600 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2"
            >
              {busy ? <Loader2 className="animate-spin" size={15} /> : <ShieldCheck size={15} />}
              Salvar segredos do webhook
            </button>
          </form>
        </div>
      )}

      {isConnected && !isActiveProvider && (
        <p className="text-xs rounded-lg p-3 text-amber-300 bg-amber-500/10 border border-amber-500/20">
          O canal em uso pelo SGA é a Zernio. Use o botão abaixo para passar a enviar pela Meta.
        </p>
      )}

      {!isConnected && (
        <div className="border-t border-slate-800 pt-4 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Credenciais da Meta Cloud API</h3>
            <p className="text-xs text-slate-400 mt-1">
              Informe um token de acesso do sistema, o Phone Number ID e o WABA ID gerados no Meta Business.
            </p>
          </div>
          <form onSubmit={saveManualToken} className="space-y-3">
            <label className="block text-xs text-slate-400" htmlFor="meta-access-token">
              Token de acesso do sistema
            </label>
            <input
              id="meta-access-token"
              type="password"
              autoComplete="new-password"
              spellCheck="false"
              value={accessToken}
              onChange={(event) => setAccessToken(event.target.value)}
              placeholder="EAA…"
              className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2.5 text-white outline-none focus:border-accent font-mono text-sm"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1" htmlFor="meta-phone-number-id">Phone Number ID</label>
                <input
                  id="meta-phone-number-id"
                  value={phoneNumberId}
                  onChange={(event) => setPhoneNumberId(event.target.value.replace(/\D/g, ''))}
                  placeholder="106540352242922"
                  className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2.5 text-white outline-none focus:border-accent font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1" htmlFor="meta-waba-id">WABA ID</label>
                <input
                  id="meta-waba-id"
                  value={wabaId}
                  onChange={(event) => setWabaId(event.target.value.replace(/\D/g, ''))}
                  placeholder="102290129340398"
                  className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2.5 text-white outline-none focus:border-accent font-mono text-sm"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1" htmlFor="meta-app-secret-init">
                  App Secret (opcional agora)
                </label>
                <input
                  id="meta-app-secret-init"
                  type="password"
                  autoComplete="new-password"
                  spellCheck="false"
                  value={appSecret}
                  onChange={(event) => setAppSecret(event.target.value)}
                  placeholder="Chave secreta do App na Meta"
                  className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2.5 text-white outline-none focus:border-accent font-mono text-sm"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-slate-400" htmlFor="meta-verify-token-init">
                    Verify Token (opcional agora)
                  </label>
                  <button
                    type="button"
                    onClick={generateVerifyToken}
                    className="text-[11px] font-semibold text-indigo-400 hover:underline"
                  >
                    Gerar token
                  </button>
                </div>
                <input
                  id="meta-verify-token-init"
                  type="text"
                  autoComplete="off"
                  spellCheck="false"
                  value={webhookVerifyToken}
                  onChange={(event) => setWebhookVerifyToken(event.target.value)}
                  placeholder="Token de verificação do Webhook"
                  className="w-full bg-input border border-slate-600 rounded-lg px-4 py-2.5 text-white outline-none focus:border-accent font-mono text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy || !accessToken || !phoneNumberId || !wabaId}
              className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-lg font-bold flex items-center justify-center gap-2"
            >
              {busy ? <Loader2 className="animate-spin" size={17} /> : <ShieldCheck size={17} />}
              Validar e salvar
            </button>
          </form>
        </div>
      )}

      {meta.status === 'valid' && (
        <div className="border-t border-slate-800 pt-4 space-y-3">
          <h3 className="text-sm font-semibold text-white">Registrar o número na Meta</h3>
          <p className="text-xs text-slate-400">
            O número já está vinculado ao SGA, mas a Meta ainda não o habilitou para a API. Informe o PIN de 6 dígitos para concluir.
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="password"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="flex-1 min-w-0 bg-input border border-slate-600 rounded-lg px-4 py-2.5 text-white outline-none focus:border-accent font-mono text-sm"
            />
            <button
              type="button"
              onClick={registerNumber}
              disabled={busy || !/^\d{6}$/.test(pin)}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-lg font-bold flex items-center justify-center gap-2"
            >
              {busy ? <Loader2 className="animate-spin" size={17} /> : <ShieldCheck size={17} />}
              Registrar número
            </button>
          </div>
        </div>
      )}

      {(hasToken || isConnected) && (
        <div className="border-t border-slate-800 pt-4 flex flex-wrap gap-2">
          {isConnected && !isActiveProvider && (
            <button
              type="button"
              onClick={activate}
              disabled={busy}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2.5 rounded-lg font-bold text-sm flex items-center gap-2"
            >
              <MessageCircle size={16} /> Usar este canal
            </button>
          )}
          <button
            type="button"
            onClick={refreshStatus}
            disabled={busy}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-semibold flex items-center gap-2"
          >
            {busy ? <Loader2 className="animate-spin" size={15} /> : <RefreshCw size={15} />}
            Atualizar status
          </button>
          <button
            type="button"
            onClick={disconnect}
            disabled={busy}
            className="px-3 py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 disabled:opacity-50 text-red-300 text-xs font-semibold flex items-center gap-2"
          >
            <Trash2 size={15} /> Desconectar
          </button>
        </div>
      )}

      {(errorMessage || notice) && (
        <p className={`text-xs rounded-lg p-3 ${errorMessage ? 'text-red-300 bg-red-500/10 border border-red-500/20' : 'text-emerald-300 bg-emerald-500/10 border border-emerald-500/20'}`}>
          {errorMessage || notice}
        </p>
      )}
    </section>
  );
};

export default MetaIntegrationCard;
