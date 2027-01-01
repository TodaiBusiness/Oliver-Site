/* =========================================================================
   PROJETOS: o que a TODAI construiu.
   -------------------------------------------------------------------------
   Cada projeto usa uma captura real. `image` é o caminho base em public/ sem
   o tema e sem a extensão: o site carrega <image>-escuro.webp ou
   <image>-claro.webp conforme o tema do visitante. `gallery` segue a mesma
   regra e aparece no detalhe.

   Campos: id, title, tagline, category, status, technologies, image, imageAlt,
   featured, gallery, problem, solution, features, link.
   `link: null` esconde o botão "Abrir projeto" em vez de gerar link morto.

   Opcionais: `showcase` troca a imagem pelo celular em 3D com o tour das
   telas (ver PhoneShowcase); `perks` são as vantagens listadas no destaque;
   `moreFeatures` aparece no detalhe como "Também tem"; `cta` é um botão
   interno extra; `whatsappMessage` substitui a mensagem padrão.
   ========================================================================= */

export const projects = [
  {
    id: 'celular',
    title: 'TODAI no celular',
    tagline: 'O mesmo PDV TODAI, no seu bolso.',
    category: 'App',
    status: 'Entregue',
    technologies: ['React', 'PWA', 'Offline'],
    image: '/celular/mesas',
    imageAlt: 'App TODAI no celular com o mapa de mesas do salão.',
    featured: true,
    gallery: [],
    showcase: {
      splash: '/celular/abertura',
      desktop: {
        shot: '/celular/pdv-cozinha',
        splash: '/celular/pdv-abertura',
        syncStep: 'comanda',
        ticket: {
          title: 'Mesa 12',
          subtitle: 'Comanda 12 · Ana, pelo celular',
          item: '1× Hambúrguer da casa',
          note: 'Ao ponto, + Bacon extra, sem Cebola',
        },
      },
      tour: [
        {
          id: 'mesas',
          shot: '/celular/mesas',
          group: 'Mesas e comandas',
          label: 'Mesas',
          caption: 'O mapa mostra o que está na cozinha, o que está pronto e quem espera há mais tempo.',
          tap: [50, 58],
        },
        {
          id: 'comanda',
          shot: '/celular/comanda',
          group: 'Mesas e comandas',
          label: 'Comanda',
          caption: 'Adicionais e observações. Ao enviar, o pedido aparece na Cozinha do PDV.',
          tap: [70, 95.5],
        },
        {
          id: 'pix',
          shot: '/celular/pix',
          group: 'Pix e cartão',
          label: 'Pagamento',
          caption: 'Pix com QR Code, cartão ou dinheiro com troco, cobrado ali mesmo.',
          tap: [50, 95.5],
        },
        {
          id: 'nfce',
          shot: '/celular/nfce',
          group: 'NFC-e',
          label: 'NFC-e',
          caption: 'Em fase de testes: a nota sai pelo celular, com DANFE para compartilhar ou imprimir.',
          tap: null,
        },
        {
          id: 'delivery',
          shot: '/celular/delivery',
          group: 'Delivery',
          label: 'Delivery',
          caption: 'Pedidos do iFood e do WhatsApp chegam no mesmo lugar. 99Food em breve.',
          tap: [82, 48],
        },
        {
          id: 'painel',
          shot: '/celular/painel',
          group: 'Painel ao vivo',
          label: 'Painel',
          caption: 'Faturamento do dia, caixas abertos e o que pede atenção.',
          tap: null,
        },
        {
          id: 'estoque',
          shot: '/celular/estoque',
          group: 'Estoque',
          label: 'Estoque',
          caption: 'Busca por nome ou código de barras, com alerta de estoque baixo.',
          tap: null,
        },
        {
          id: 'ponto',
          shot: '/celular/ponto',
          group: 'Ponto',
          label: 'Meu ponto',
          caption: 'Cada pessoa registra entrada, intervalo e saída no próprio celular.',
          tap: [50, 95.5],
        },
      ],
    },
    perks: [
      'Incluso no seu plano',
      'Celular e tablet, Android e iPhone',
      'Instala pelo navegador, sem loja de apps',
      'Comandas continuam sem internet',
      'Acesso também fora da loja',
    ],
    problem:
      'O PDV ficava preso ao balcão: o garçom anotava no papel, o pedido era digitado de novo no caixa e o dono só via o faturamento quando chegava na loja.',
    solution:
      'Um app que instala pelo navegador no celular ou tablet de cada pessoa e trabalha junto com o PDV da loja. Garçom, caixa, cozinha e gestão usam os mesmos cadastros, cada um com o próprio PIN e as permissões do seu perfil.',
    features: [
      'Mesas e comandas com envio à cozinha',
      'Caixa no celular: Pix, cartão e dinheiro com troco',
      'NFC-e com DANFE para compartilhar ou imprimir (em fase de testes)',
      'Cozinha no tablet ou no computador, com alerta de atraso',
      'Delivery do iFood e do WhatsApp (99Food em breve)',
      'Painel de faturamento ao vivo',
      'Estoque com leitor de código pela câmera',
      'Ponto e equipe pelo celular',
    ],
    moreFeatures: [
      'agenda de atendimentos',
      'senhas de retirada',
      'contas a pagar e fiado',
      'comissões',
      'pedidos de compra e entrada de NF-e',
      'fichas técnicas',
      'impressora térmica Bluetooth',
      'tema claro e escuro',
    ],
    cta: { label: 'Testar o PDV', to: '/sistema/pdv' },
    whatsappMessage: 'Olá! Vi o site da TODAI e quero conhecer o PDV TODAI no celular.',
    link: null,
  },
  {
    id: 'erp',
    title: 'Sistema de Gestão Empresarial',
    tagline: 'Estoque, vendas, PDV e comandas em um sistema só.',
    category: 'Sistema Desktop',
    status: 'Entregue',
    technologies: ['C#', 'PostgreSQL', 'PDV', 'Estoque', 'Comandas'],
    image: '/sistema/painel',
    imageAlt:
      'Painel do TODAI com faturamento, lucro, margem e vendas do período, o que precisa de atenção e as últimas vendas.',
    featured: false,
    gallery: ['/sistema/comandas', '/sistema/caixa', '/sistema/estoque'],
    problem:
      'Venda, estoque e comandas viviam em fluxos separados, obrigando a repetir a mesma informação em mais de um lugar e dificultando enxergar a operação como um todo.',
    solution:
      'Um sistema integrado onde o mesmo cadastro alimenta o PDV, o controle de estoque e o fechamento de comandas, com os dados centralizados em um banco PostgreSQL.',
    features: [
      'Controle de estoque',
      'Registro de vendas',
      'PDV',
      'Comandas',
      'Banco de dados PostgreSQL',
      'Relatórios operacionais',
    ],
    link: null,
  },
  {
    id: 'site-institucional',
    title: 'Site Institucional',
    tagline: 'Presença digital responsiva e rápida.',
    category: 'Web',
    status: 'Entregue',
    technologies: ['HTML', 'CSS', 'JavaScript', 'Netlify'],
    image: '/sistema/site',
    imageAlt:
      'Página inicial do site da TODAI, com o título, os caminhos para a loja e para o projeto sob medida, e o sistema no computador e no celular.',
    featured: false,
    gallery: [],
    problem:
      'A empresa não tinha uma presença digital que correspondesse ao nível do trabalho que entrega.',
    solution:
      'Site institucional moderno e responsivo, construído para carregar rápido e funcionar bem em qualquer tela, publicado com deploy contínuo.',
    features: [
      'Layout responsivo',
      'Performance otimizada',
      'Estrutura para SEO',
      'Deploy contínuo',
    ],
    link: null,
  },
  {
    id: 'integracoes-delivery',
    title: 'Integrações de delivery',
    tagline: 'Pedidos de iFood e 99Food na Central de Delivery do sistema.',
    category: 'Integração',
    status: 'Em desenvolvimento',
    technologies: ['C#', 'APIs', 'iFood', '99Food'],
    image: '/sistema/integracoes',
    imageAlt:
      'Tela Integrações do TODAI, com os cartões do iFood e da 99Food e o botão Conectar com código.',
    featured: false,
    gallery: [],
    problem:
      'Pedidos de aplicativos de delivery chegam por canais separados do sistema e precisam ser conferidos e lançados à mão.',
    solution:
      'Conexão com a conta oficial da loja para receber os pedidos na Central de Delivery. Os dados de acesso ficam protegidos no computador da loja.',
    features: [
      'Conexão com a conta oficial do iFood por código',
      'Conexão com a 99Food, quando o acesso for liberado',
      'Central de Delivery para receber os pedidos',
      'Conexão manual para casos avançados',
    ],
    link: null,
  },
];

export const featuredProject = projects.find((p) => p.featured) ?? projects[0];
export const otherProjects = projects.filter((p) => p.id !== featuredProject.id);
