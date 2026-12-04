import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';

const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const [promptValue, setPromptValue] = useState('');
  const [promptError, setPromptError] = useState('');
  const resolverRef = useRef(null);

  const closeWith = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    setPromptValue('');
    setPromptError('');
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback((input) => {
    const options = typeof input === 'string' ? { message: input } : (input || {});
    return new Promise((resolve) => {
      if (resolverRef.current) {
        resolverRef.current(false);
      }
      resolverRef.current = resolve;
      setPromptValue('');
      setPromptError('');
      setDialog({
        mode: 'confirm',
        title: options.title || 'Confirmar ação',
        message: options.message || '',
        confirmLabel: options.confirmLabel || 'Confirmar',
        cancelLabel: options.cancelLabel || 'Cancelar',
        tone: options.tone || 'danger',
      });
    });
  }, []);

  const prompt = useCallback((input) => {
    const options = typeof input === 'string' ? { message: input } : (input || {});
    return new Promise((resolve) => {
      if (resolverRef.current) {
        resolverRef.current(null);
      }
      resolverRef.current = resolve;
      setPromptValue(options.defaultValue || '');
      setPromptError('');
      setDialog({
        mode: 'prompt',
        title: options.title || 'Informar detalhe',
        message: options.message || '',
        placeholder: options.placeholder || '',
        minLength: Number(options.minLength || 0),
        confirmLabel: options.confirmLabel || 'Continuar',
        cancelLabel: options.cancelLabel || 'Cancelar',
        tone: options.tone || 'primary',
      });
    });
  }, []);

  const notify = useCallback((input) => {
    const options = typeof input === 'string' ? { message: input } : (input || {});
    return new Promise((resolve) => {
      if (resolverRef.current) {
        resolverRef.current(false);
      }
      resolverRef.current = resolve;
      setPromptValue('');
      setPromptError('');
      setDialog({
        mode: 'alert',
        title: options.title || 'Aviso',
        message: options.message || '',
        confirmLabel: options.confirmLabel || 'Entendi',
        tone: options.tone || 'primary',
      });
    });
  }, []);

  useEffect(() => {
    if (!dialog) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        closeWith(dialog.mode === 'alert' ? true : dialog.mode === 'prompt' ? null : false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, closeWith]);

  const handleConfirmClick = () => {
    if (!dialog) return;
    if (dialog.mode === 'prompt') {
      const trimmed = promptValue.trim();
      if (dialog.minLength > 0 && trimmed.length < dialog.minLength) {
        setPromptError(`Informe pelo menos ${dialog.minLength} caracteres.`);
        return;
      }
      closeWith(trimmed);
      return;
    }
    closeWith(true);
  };

  const handleCancelClick = () => {
    if (!dialog) return;
    closeWith(dialog.mode === 'alert' ? true : dialog.mode === 'prompt' ? null : false);
  };

  const confirmButtonCls =
    dialog?.tone === 'danger'
      ? 'bg-red-600 hover:bg-red-700 text-white'
      : 'bg-blue-600 hover:bg-blue-700 text-white';

  return (
    <ConfirmContext.Provider value={{ confirm, prompt, alert: notify }}>
      {children}
      {dialog && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          onClick={handleCancelClick}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-[18px] border border-black/10 bg-white text-[#1d1d1f]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-black/10 bg-[#f5f5f7] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                    dialog.tone === 'danger'
                      ? 'bg-red-50 text-red-700'
                      : 'bg-blue-50 text-[#0066cc]'
                  }`}
                >
                  {dialog.tone === 'danger' ? <AlertTriangle size={18} /> : <HelpCircle size={18} />}
                </span>
                <h3 id="confirm-dialog-title" className="text-base font-semibold text-[#1d1d1f]">
                  {dialog.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCancelClick}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#66666a] hover:bg-black/5 hover:text-[#1d1d1f]"
                aria-label="Fechar"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 px-5 py-4">
              <p className="whitespace-pre-line text-sm leading-6 text-[#333333]">{dialog.message}</p>
              {dialog.mode === 'prompt' && (
                <div>
                  <textarea
                    rows={3}
                    autoFocus
                    placeholder={dialog.placeholder}
                    value={promptValue}
                    onChange={(e) => {
                      setPromptValue(e.target.value);
                      if (promptError) setPromptError('');
                    }}
                    className="w-full rounded-lg border border-[#e0e0e0] bg-white px-3 py-2 text-sm text-[#1d1d1f] outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-[#0066cc]/15"
                  />
                  {promptError && <p className="mt-1 text-xs font-medium text-red-700">{promptError}</p>}
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse justify-end gap-2.5 border-t border-black/10 px-5 py-3.5 sm:flex-row">
              {dialog.mode !== 'alert' && (
                <button
                  type="button"
                  onClick={handleCancelClick}
                  className="inline-flex min-h-10 items-center justify-center rounded-full border border-black/15 bg-white px-4 text-sm font-medium text-[#1d1d1f] transition hover:bg-[#f5f5f7]"
                >
                  {dialog.cancelLabel}
                </button>
              )}
              <button
                type="button"
                autoFocus={dialog.mode !== 'prompt'}
                onClick={handleConfirmClick}
                className={`inline-flex min-h-10 items-center justify-center rounded-full px-5 text-sm font-medium transition active:scale-95 ${confirmButtonCls}`}
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    return {
      confirm: async (msg) => window.confirm(typeof msg === 'string' ? msg : msg?.message || ''),
      prompt: async (msg) => window.prompt(typeof msg === 'string' ? msg : msg?.message || ''),
      alert: async (msg) => window.alert(typeof msg === 'string' ? msg : msg?.message || ''),
    };
  }
  return ctx;
}
