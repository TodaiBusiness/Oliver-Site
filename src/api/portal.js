/* =========================================================================
   Cliente HTTP do portal da loja (/api/portal/:slug/...).
   Separado de api/client.js: a sessão do portal é OUTRA (cookie oi_portal_<slug>),
   e um 401 aqui não derruba a conta do site. Toda escrita leva X-Portal-Request,
   que o servidor exige (um site de terceiros não consegue enviá-lo).
   ========================================================================= */

import { ApiError } from './client.js';
import { comporEndereco, partesDoEndereco } from '../../shared/endereco.js';

/** Só as partes do endereço (sem apelido nem outros campos), em texto. */
export { partesDoEndereco };

/**
 * CEP → {cep, rua, bairro, cidade, uf}; `null` quando o CEP não existe. Quem consulta ViaCEP/BrasilAPI é o
 * servidor do site (o navegador só fala com a própria origem). Erro de rede ou serviço fora: ApiError.
 */
export async function buscarCep(cep, { signal } = {}) {
  let response;
  try {
    response = await fetch(`/api/cep/${encodeURIComponent(cep)}`, { credentials: 'same-origin', signal });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError(0, 'SEM_CONEXAO', 'Sem conexão.');
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new ApiError(response.status, 'CEP_INDISPONIVEL', 'Não deu para consultar o CEP agora.');
  return response.json();
}

export const PORTAL_SESSION_EXPIRED = 'todai:portal-session-expired';

/* Rotas públicas: um 401 nelas nunca quer dizer "sua sessão caiu". */
const PUBLIC_PATHS = new Set(['/cardapio', '/frete', '/cupom', '/convidado', '/agenda', '/agenda/horarios', '/agenda/vagas']);

async function request(slug, method, path, body) {
  let response;
  try {
    response = await fetch(`/api/portal/${encodeURIComponent(slug)}${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Portal-Request': '1',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'SEM_CONEXAO', 'Sem conexão. Confira a internet e tente de novo.');
  }

  const text = await response.text();
  let payload = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new ApiError(response.status, 'RESPOSTA_INVALIDA', 'Resposta inesperada. Tente de novo.');
    }
  }

  if (!response.ok) {
    /* 401 em rota que exige sessão: a sessão caiu (inatividade, troca de senha). Login errado também é 401, mas aí a pessoa já está na tela de entrada. */
    if (response.status === 401 && !path.startsWith('/login') && path !== '/me' && !PUBLIC_PATHS.has(path.split('?')[0])) {
      window.dispatchEvent(new CustomEvent(PORTAL_SESSION_EXPIRED, { detail: { slug } }));
    }
    throw new ApiError(
      response.status,
      payload.error ?? 'ERRO',
      payload.message ?? 'Algo deu errado. Tente de novo.',
      payload.details
    );
  }
  return payload;
}

export function portalApi(slug) {
  const get = (path) => request(slug, 'GET', path);
  const post = (path, body) => request(slug, 'POST', path, body ?? {});
  return {
    vitrine: () => get('/vitrine'),
    me: () => get('/me'),
    login: (body) => post('/login', body),
    logout: () => post('/logout'),
    register: (body) => post('/register', body),
    forgot: (email) => post('/forgot', { email }),
    reset: (body) => post('/reset', body),
    catalogo: () => get('/catalogo'),
    /* Portal v2 */
    cardapio: () => get('/cardapio'),
    /* Texto do endereço (como a loja lê) e as partes (para a API localizar melhor; a API antiga ignora). */
    frete: (partes) => post('/frete', { endereco: comporEndereco(partes), enderecoPartes: partesDoEndereco(partes) }),
    cupom: (codigo, subtotal) => post('/cupom', { codigo, subtotal }),
    convidado: (body) => post('/convidado', body),
    criarSenha: (body) => post('/conta/senha', body),
    salvarEnderecos: (enderecos) => post('/enderecos', { enderecos }),
    pedidos: () => get('/pedidos'),
    pedido: (id) => get(`/pedidos/${encodeURIComponent(id)}`),
    criarPedido: (body) => post('/pedidos', body),
    cancelar: (id) => post(`/pedidos/${encodeURIComponent(id)}/cancelar`),
    fiado: () => get('/fiado'),
    agenda: () => get('/agenda'),
    horarios: ({ servicos, profissionalId, data, porte }) => {
      const q = new URLSearchParams({ servicos: servicos.join(','), profissionalId: profissionalId || 'qualquer', data });
      if (porte) q.set('porte', porte);
      return get(`/agenda/horarios?${q}`);
    },
    vagas: ({ servicos, profissionalId, de, dias, porte }) => {
      const q = new URLSearchParams({ servicos: servicos.join(','), profissionalId: profissionalId || 'qualquer', de, dias });
      if (porte) q.set('porte', porte);
      return get(`/agenda/vagas?${q}`);
    },
    agendamentos: () => get('/agendamentos'),
    agendamento: (id) => get(`/agendamentos/${encodeURIComponent(id)}`),
    criarAgendamento: (body) => post('/agendamentos', body),
    cancelarAgendamento: (id) => post(`/agendamentos/${encodeURIComponent(id)}/cancelar`),
    remarcarAgendamento: (id, body) => post(`/agendamentos/${encodeURIComponent(id)}/remarcar`, body),
  };
}
