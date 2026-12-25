import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './app/AuthContext.jsx';
import ProtectedRoute from './app/ProtectedRoute.jsx';
import MessageNotifier from './components/MessageNotifier.jsx';
import RouteSeo from './app/RouteSeo.jsx';
import PageTracker from './app/PageTracker.jsx';

import { RAMOS_NAV } from '../shared/ramos.js';
import SiteLayout from './components/SiteLayout.jsx';
import Home from './pages/Home.jsx';
import Sistema from './pages/Sistema.jsx';
import Precos from './pages/Precos.jsx';
import Servicos from './pages/Servicos.jsx';
import ServicoLandingPages from './pages/ServicoLandingPages.jsx';
import ServicoSites from './pages/ServicoSites.jsx';
import ServicoSaas from './pages/ServicoSaas.jsx';
import ProjetosPage from './pages/ProjetosPage.jsx';
import ComoFunciona from './pages/ComoFunciona.jsx';
import Contato from './pages/Contato.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import ClientAreaInfo from './pages/ClientAreaInfo.jsx';
import Buy from './pages/Buy.jsx';
import ThankYou from './pages/ThankYou.jsx';
import Download from './pages/Download.jsx';
import Terms from './pages/Terms.jsx';
import Privacy from './pages/Privacy.jsx';
import MyLicense from './pages/MyLicense.jsx';
import NotFound from './pages/NotFound.jsx';

/* Telas que a maioria dos visitantes não abre: ficam fora do pacote principal. */
const Pdv = lazy(() => import('./pages/Pdv.jsx'));
const Ramo = lazy(() => import('./pages/Ramo.jsx'));
const TrocarCartao = lazy(() => import('./pages/TrocarCartao.jsx'));
const Assinar = lazy(() => import('./pages/Assinar.jsx'));
const ClientArea = lazy(() => import('./pages/client/ClientArea.jsx'));
const AdminArea = lazy(() => import('./pages/admin/AdminArea.jsx'));
const PortalApp = lazy(() => import('./pages/portal/PortalApp.jsx'));

function sobDemanda(Page) {
  return (
    <Suspense
      fallback={
        <div className="panel-loading" role="status" aria-live="polite">
          <span className="panel-loading__dot" />
          Carregando…
        </div>
      }
    >
      <Page />
    </Suspense>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        {/* Fora das rotas: o aviso aparece em qualquer página. */}
        <MessageNotifier />
        <RouteSeo />
        <PageTracker />

        <Routes>
          {/* ---- Site público ---- */}
          <Route element={<SiteLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/sistema" element={<Sistema />} />
            <Route path="/sistema/pdv" element={sobDemanda(Pdv)} />
            {RAMOS_NAV.map((ramo) => (
              <Route key={ramo.to} path={ramo.to} element={sobDemanda(Ramo)} />
            ))}
            <Route path="/assinar" element={sobDemanda(Assinar)} />
            <Route path="/precos" element={<Precos />} />
            <Route path="/servicos" element={<Servicos />} />
            <Route path="/servicos/landing-pages" element={<ServicoLandingPages />} />
            <Route path="/servicos/sites" element={<ServicoSites />} />
            <Route path="/servicos/saas" element={<ServicoSaas />} />
            <Route path="/projetos" element={<ProjetosPage />} />
            <Route path="/como-funciona" element={<ComoFunciona />} />
            <Route path="/contato" element={<Contato />} />
            <Route path="/comprar" element={<Buy />} />
            <Route path="/obrigado" element={<ThankYou />} />
            <Route path="/baixar" element={<Download />} />
            <Route path="/termos" element={<Terms />} />
            <Route path="/privacidade" element={<Privacy />} />
            <Route path="/minha-licenca" element={<MyLicense />} />
            <Route path="/trocar-cartao/:token?" element={<TrocarCartao />} />
            <Route path="/area-do-cliente" element={<ClientAreaInfo />} />
          </Route>
          <Route path="/login" element={<Login />} />
          <Route path="/cadastro" element={<Register />} />
          <Route path="/esqueci-senha" element={<ForgotPassword />} />
          <Route path="/redefinir-senha" element={<ResetPassword />} />

          {/* ---- Portal de pedidos da loja: layout próprio, fora do SiteLayout, carregado só quando alguém abre /l/... ---- */}
          <Route path="/l/:slug/*" element={sobDemanda(PortalApp)} />

          {/* ---- Área do cliente e painel: cada um baixa só quando alguém abre ---- */}
          <Route path="/cliente/*" element={<ProtectedRoute>{sobDemanda(ClientArea)}</ProtectedRoute>} />
          <Route path="/admin/*" element={<ProtectedRoute requireAdmin>{sobDemanda(AdminArea)}</ProtectedRoute>} />

          {/* ---- Rotas antigas / desconhecidas ---- */}
          <Route path="/dashboard" element={<Navigate to="/cliente" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
