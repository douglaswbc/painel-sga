import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export default function NotFound() {
  const { user } = useAuth();
  const target = user ? (user.role === 'admin' ? '/admin' : '/dashboard') : '/';

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f5f7] px-4 py-12 text-[#1d1d1f]">
      <section className="w-full max-w-md rounded-[18px] border border-black/10 bg-white p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-[#0066cc]">
          <Compass size={26} aria-hidden="true" />
        </div>
        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-[#7a7a7a]">Erro 404</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#1d1d1f]">Página não encontrada</h1>
        <p className="mt-2 text-sm leading-6 text-[#66666a]">
          O endereço que você acessou não existe ou foi movido.
        </p>
        <Link
          to={target}
          className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#0066cc] px-6 text-sm font-medium text-white transition hover:bg-[#005ab4] active:scale-95"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {user ? 'Voltar ao painel' : 'Ir para o início'}
        </Link>
      </section>
    </main>
  );
}
