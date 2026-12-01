import { Route, Routes } from 'react-router-dom';
import '@fontsource-variable/figtree';
import '../../styles/portal.css';
import '../../styles/portal-v2.css';
import PortalLayout from './PortalLayout.jsx';
import PortalHome from './PortalHome.jsx';
import { PortalLogin, PortalRegister, PortalForgot, PortalReset, RequireLogin } from './PortalAuth.jsx';
import PortalCart from './PortalCart.jsx';
import { PortalOrders, PortalOrder } from './PortalOrders.jsx';
import PortalBooking from './PortalBooking.jsx';
import { PortalAppointments, PortalAppointment } from './PortalAppointments.jsx';
import { PortalFiado, PortalAccount, PortalNotFound } from './PortalMore.jsx';

/** Rotas do portal de uma loja (/l/:slug/...), em um pacote à parte do site. */
export default function PortalApp() {
  return (
    <Routes>
      <Route element={<PortalLayout />}>
        <Route index element={<PortalHome />} />
        <Route path="entrar" element={<PortalLogin />} />
        <Route path="cadastro" element={<PortalRegister />} />
        <Route path="esqueci-senha" element={<PortalForgot />} />
        <Route path="redefinir-senha" element={<PortalReset />} />
        <Route path="catalogo" element={<PortalHome />} />
        <Route path="carrinho" element={<RequireLogin allowGuest><PortalCart /></RequireLogin>} />
        <Route path="pedidos" element={<RequireLogin><PortalOrders /></RequireLogin>} />
        <Route path="pedidos/:id" element={<RequireLogin><PortalOrder /></RequireLogin>} />
        <Route path="agendar" element={<RequireLogin><PortalBooking /></RequireLogin>} />
        <Route path="agendamentos" element={<RequireLogin><PortalAppointments /></RequireLogin>} />
        <Route path="agendamentos/:id" element={<RequireLogin><PortalAppointment /></RequireLogin>} />
        <Route path="fiado" element={<RequireLogin><PortalFiado /></RequireLogin>} />
        <Route path="conta" element={<RequireLogin><PortalAccount /></RequireLogin>} />
        <Route path="*" element={<PortalNotFound />} />
      </Route>
    </Routes>
  );
}
