import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export default function PwaPrompt() {
  const [installEvent, setInstallEvent] = useState(null);
  const [installDismissed, setInstallDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('sga_pwa_install_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.warn('[pwa] Falha ao registrar service worker:', error);
    },
  });

  useEffect(() => {
    const onBeforeInstall = (event) => {
      event.preventDefault();
      setInstallEvent(event);
    };
    const onInstalled = () => {
      setInstallEvent(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!installEvent) return;
    installEvent.prompt();
    const choice = await installEvent.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') {
      setInstallEvent(null);
    }
  };

  const dismissInstall = () => {
    setInstallDismissed(true);
    try {
      sessionStorage.setItem('sga_pwa_install_dismissed', '1');
    } catch {
      // Ignora erro de storage
    }
  };

  if (needRefresh) {
    return (
      <div className="fixed bottom-20 right-4 z-[90] flex max-w-sm items-center gap-3 rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm text-[#1d1d1f] shadow-lg md:bottom-5">
        <RefreshCw size={18} className="shrink-0 text-[#0066cc]" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Nova versão disponível</p>
          <p className="text-xs text-[#66666a]">Atualize para carregar as últimas melhorias.</p>
        </div>
        <button
          type="button"
          onClick={() => updateServiceWorker(true)}
          className="shrink-0 rounded-full bg-[#0066cc] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#005ab4]"
        >
          Atualizar
        </button>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          className="rounded-full p-1 text-[#7a7a7a] hover:bg-black/5"
          aria-label="Fechar aviso de atualização"
        >
          <X size={15} />
        </button>
      </div>
    );
  }

  if (installEvent && !installDismissed) {
    return (
      <div className="fixed bottom-20 right-4 z-[90] flex max-w-sm items-center gap-3 rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm text-[#1d1d1f] shadow-lg md:bottom-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0066cc]">
          <Download size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Instalar Painel SGA</p>
          <p className="text-xs text-[#66666a]">Acesse rápido direto da tela inicial.</p>
        </div>
        <button
          type="button"
          onClick={handleInstall}
          className="shrink-0 rounded-full bg-[#0066cc] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#005ab4]"
        >
          Instalar
        </button>
        <button
          type="button"
          onClick={dismissInstall}
          className="rounded-full p-1 text-[#7a7a7a] hover:bg-black/5"
          aria-label="Dispensar instalação"
        >
          <X size={15} />
        </button>
      </div>
    );
  }

  return null;
}
