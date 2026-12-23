import { Route, Routes } from 'react-router-dom';
import AdminLayout from './AdminLayout.jsx';
import AdminDashboard from './Dashboard.jsx';
import AdminProjects from './Projects.jsx';
import AdminClients from './Clients.jsx';
import AdminClientDetail from './ClientDetail.jsx';
import AdminRequests from './Requests.jsx';
import AdminAudit from './Audit.jsx';
import ClientRequestDetail from '../client/RequestDetail.jsx';
import Messages from '../Messages.jsx';
import SecuritySettings from '../SecuritySettings.jsx';
import NotFound from '../NotFound.jsx';

/** Rotas de /admin (a sessão e o papel já foram conferidos em App.jsx). */
export default function AdminArea() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<AdminDashboard />} />
        <Route path="projetos" element={<AdminProjects />} />
        <Route path="clientes" element={<AdminClients />} />
        <Route path="clientes/:id" element={<AdminClientDetail />} />
        <Route path="solicitacoes" element={<AdminRequests />} />
        <Route path="solicitacoes/:id" element={<ClientRequestDetail basePath="/admin/solicitacoes" />} />
        <Route path="auditoria" element={<AdminAudit />} />
        <Route path="seguranca" element={<SecuritySettings />} />
        <Route path="mensagens" element={<Messages basePath="/admin/mensagens" />} />
        <Route path="mensagens/:id" element={<Messages basePath="/admin/mensagens" />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
