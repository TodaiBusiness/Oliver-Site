/* =========================================================================
   Navegação do site público: uma fonte só para o menu, o rodapé e as telas
   que apontam para os serviços. Cada serviço mora em /servicos/<slug> e cada
   ramo de loja em /sistema/<slug> (shared/ramos.js).
   ========================================================================= */

import { RAMOS_NAV } from '../../shared/ramos.js';

export const SERVICES_NAV = [
  {
    slug: 'landing-pages',
    to: '/servicos/landing-pages',
    label: 'Landing pages',
    hint: 'Uma página para uma ação: captar contatos ou vender uma oferta.',
  },
  {
    slug: 'sites',
    to: '/servicos/sites',
    label: 'Sites',
    hint: 'Várias páginas para apresentar a empresa e ser encontrada.',
  },
  {
    slug: 'saas',
    to: '/servicos/saas',
    label: 'SaaS e sistemas',
    hint: 'Sistema com login, dados e regras, usado todo dia.',
  },
];

/** Links principais do menu. `items` abre um submenu, com `all` como o link para a página geral;
    `hash: true` é uma âncora da home (fica fora do destaque de página ativa). */
export const MAIN_NAV = [
  { label: 'Sistema', to: '/sistema', items: RAMOS_NAV, all: 'Conhecer o sistema inteiro' },
  { label: 'App Todai Equipe', to: '/#app-equipe', hash: true },
  { label: 'Sob medida', to: '/servicos', items: SERVICES_NAV, all: 'Comparar os três serviços' },
  { label: 'Projetos', to: '/projetos' },
  { label: 'Preços', to: '/precos' },
];

/** Colunas do rodapé, por grupo. */
export const FOOTER_GROUPS = [
  {
    title: 'Sistema TODAI',
    links: [
      { label: 'Conhecer o sistema', to: '/sistema' },
      { label: 'Testar o PDV', to: '/sistema/pdv' },
      { label: 'Assinar', to: '/assinar' },
      { label: 'Preços', to: '/precos' },
      { label: 'Baixar', to: '/baixar' },
      { label: 'Minha licença', to: '/minha-licenca' },
    ],
  },
  {
    title: 'Para o seu ramo',
    links: RAMOS_NAV.map(({ label, to }) => ({ label, to })),
  },
  {
    title: 'Sob medida',
    links: [
      { label: 'Comparar os três', to: '/servicos' },
      ...SERVICES_NAV.map(({ label, to }) => ({ label, to })),
    ],
  },
  {
    title: 'Empresa',
    links: [
      { label: 'Projetos', to: '/projetos' },
      { label: 'Como funciona', to: '/como-funciona' },
      { label: 'Área do cliente', to: '/area-do-cliente' },
      { label: 'Contato', to: '/contato' },
      { label: 'Termos de uso', to: '/termos' },
      { label: 'Privacidade', to: '/privacidade' },
    ],
  },
];
