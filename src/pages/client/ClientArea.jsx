import { Route, Routes } from 'react-router-dom';
import ClientLayout from './ClientLayout.jsx';
import ClientDashboard from './Dashboard.jsx';
import ClientRequests from './Requests.jsx';
import ClientRequestDetail from './RequestDetail.jsx';
import Messages from '../Messages.jsx';
import SecuritySettings from '../SecuritySettings.jsx';
import NotFound from '../NotFound.jsx';

/** Rotas de /cliente (a sessão já foi conferida em App.jsx). */
export default function ClientArea() {
  return (
    <Routes>
      <Route element={<ClientLayout />}>
        <Route index element={<ClientDashboard />} />
        <Route path="solicitacoes" element={<ClientRequests />} />
        <Route path="solicitacoes/:id" element={<ClientRequestDetail />} />
        <Route path="mensagens" element={<Messages basePath="/cliente/mensagens" />} />
        <Route path="mensagens/:id" element={<Messages basePath="/cliente/mensagens" />} />
        <Route path="seguranca" element={<SecuritySettings />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
