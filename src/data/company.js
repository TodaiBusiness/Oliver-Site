/* =========================================================================
   CONFIGURAÇÃO CENTRAL DA EMPRESA
   -------------------------------------------------------------------------
   >>> ESTE É O ÚNICO ARQUIVO QUE VOCÊ PRECISA EDITAR PARA MUDAR SEUS DADOS.
   Nome, e-mail e WhatsApp são lidos daqui pelo site inteiro.
   ========================================================================= */

/**
 * WhatsApp em FORMATO INTERNACIONAL, somente números.
 * Estrutura: código do país + DDD + número.
 * Atual: (12) 98823-2512 → 55 + 12 + 988232512
 */
export const WHATSAPP_NUMBER = '5512988232512';

/**
 * E-mail de contato.
 * Pode vir de variável de ambiente (`VITE_COMPANY_EMAIL` no .env) para não
 * ficar fixo no código quando você tiver o endereço oficial da TODAI.
 * Enquanto não houver, cai no endereço informado anteriormente.
 */
export const EMAIL =
  import.meta.env?.VITE_COMPANY_EMAIL || 'vendas@todaibusiness.com';

/** E-mail de suporte (domínio oficial: todaibusiness.com). */
export const SUPPORT_EMAIL = 'suporte@todaibusiness.com';

/** Nome da empresa exibido no site inteiro (header, footer, títulos, SEO). */
export const COMPANY_NAME = 'TODAI';

/**
 * Razão social que aparece nos Termos de uso e na Política de privacidade
 * (nome informado pelo dono em 20/10/2026). A empresa ainda não foi aberta: o CNPJ sai em 2027 (decisão de
 * 24/12/2026), por isso o nome vai sem "Ltda". Quando existirem, razão social, CNPJ e endereço entram aqui (LEGAL_TAX_ID, LEGAL_ADDRESS) e nos textos.
 */
export const LEGAL_NAME = 'Nexus Soluções Tecnológicas';

export const company = {
  name: COMPANY_NAME,
  email: EMAIL,
  supportEmail: SUPPORT_EMAIL,
  whatsapp: WHATSAPP_NUMBER,
  tagline: 'Desenvolvimento de software e soluções digitais',
  description:
    'Desenvolvemos sistemas, sites, automações e soluções digitais sob medida, com foco em performance, experiência do usuário e crescimento.',
};

/**
 * Mensagens pré-preenchidas do WhatsApp.
 * O funil gera a sua própria mensagem dinamicamente — ver `src/data/funnel.js`.
 */
export const WHATSAPP_MESSAGES = {
  default: `Olá! Vi o site da ${COMPANY_NAME} e gostaria de conhecer melhor os projetos e soluções de software.`,
  project: `Olá! Vi o site da ${COMPANY_NAME} e gostaria de conversar sobre um projeto de software.`,
  quote: `Olá! Vi o site da ${COMPANY_NAME} e gostaria de um orçamento do TODAI para a minha loja.`,
  demo: `Olá! Vi o site da ${COMPANY_NAME} e quero agendar uma conversa para conhecer o sistema TODAI.`,
  pack: `Olá! Vi o site da ${COMPANY_NAME} e quero um orçamento de pacote do TODAI para vários computadores ou lojas.`,
  contact: `Olá! Vim pelo site da ${COMPANY_NAME} e gostaria de entrar em contato.`,
  floating: `Olá! Vim pelo site da ${COMPANY_NAME} e gostaria de conhecer os serviços.`,
  clientArea: `Olá! Vim pelo site da ${COMPANY_NAME} e gostaria de solicitar acesso à área do cliente.`,
  subscribe: `Olá! Quero assinar o TODAI e vi que a assinatura on-line ainda não está ligada no site.`,
  offerExpired: `Olá! O meu link com o valor combinado da instalação do TODAI venceu. Podem me mandar um novo?`,
  pixExpired: `Olá! Paguei o Pix da assinatura do TODAI, mas no site ele aparece como vencido.`,
  cardUpdate: `Olá! Preciso trocar o cartão da minha assinatura do TODAI. Podem me mandar um link novo?`,
  /* Completado com o nome do projeto no modal de detalhe. */
  projectPrefix: `Olá! Vi o site da ${COMPANY_NAME} e me interessei pelo projeto`,
};
