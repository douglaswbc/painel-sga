import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import { Loader2 } from 'lucide-react';
import 'react-toastify/dist/ReactToastify.css';

import { AuthProvider } from './contexts/AuthContext';
import { ConfirmProvider } from './contexts/ConfirmContext';
import DashboardLayout from './components/DashboardLayout';
import PwaPrompt from './components/PwaPrompt';

const Login = lazy(() => import('./pages/Login'));
const Landing = lazy(() => import('./pages/Landing'));
const Cadastro = lazy(() => import('./pages/Cadastro'));
const Assinatura = lazy(() => import('./pages/Assinatura'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Locatarios = lazy(() => import('./pages/Locatarios'));
const Veiculos = lazy(() => import('./pages/Veiculos'));
const Contratos = lazy(() => import('./pages/Contratos'));
const Cobrancas = lazy(() => import('./pages/Cobrancas'));
const Mensagens = lazy(() => import('./pages/Mensagens'));
const Triagem = lazy(() => import('./pages/Triagem'));
const Configuracoes = lazy(() => import('./pages/Configuracoes'));
const Admin = lazy(() => import('./pages/Admin'));
const Acessos = lazy(() => import('./pages/Acessos'));
const ZernioCallback = lazy(() => import('./pages/ZernioCallback'));
const CandidateApplication = lazy(() => import('./pages/CandidateApplication'));
const PaymentNotice = lazy(() => import('./pages/PaymentNotice'));
const TenantPortal = lazy(() => import('./pages/TenantPortal'));
const NotFound = lazy(() => import('./pages/NotFound'));

function RouteLoader() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-8">
      <Loader2 className="animate-spin text-[#0066cc]" size={32} aria-label="Carregando página" />
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <ConfirmProvider>
        <Router>
          <div className="min-h-screen bg-[#f5f5f7]">
            <Suspense fallback={<RouteLoader />}>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/cadastro" element={<Cadastro />} />
                <Route path="/assinar" element={<Cadastro />} />
                <Route path="/zernio/callback" element={<ZernioCallback />} />
                <Route path="/inscricao/:token" element={<CandidateApplication />} />
                <Route path="/portal/:token" element={<TenantPortal />} />
                <Route path="/pagar/aviso/:motivo" element={<PaymentNotice />} />

                {/* Rotas Protegidas pelo DashboardLayout */}
                <Route element={<DashboardLayout />}>
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/locatarios" element={<Locatarios />} />
                  <Route path="/clientes" element={<Locatarios />} />
                  <Route path="/veiculos" element={<Veiculos />} />
                  <Route path="/ativos" element={<Veiculos />} />
                  <Route path="/contratos" element={<Contratos />} />
                  <Route path="/cobrancas" element={<Cobrancas />} />
                  <Route path="/mensagens" element={<Mensagens />} />
                  <Route path="/triagem" element={<Triagem />} />
                  <Route path="/configuracoes" element={<Configuracoes />} />
                  <Route path="/assinatura" element={<Assinatura />} />
                  <Route path="/acessos" element={<Acessos />} />
                  <Route path="/admin" element={<Admin />} />
                </Route>

                <Route path="/" element={<Landing />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>

            <PwaPrompt />
            <ToastContainer theme="light" position="top-right" autoClose={3000} />
          </div>
        </Router>
      </ConfirmProvider>
    </AuthProvider>
  );
}

export default App;
