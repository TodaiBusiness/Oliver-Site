/* =========================================================================
   Conteúdo das páginas por ramo (/sistema/<slug>). Uma página só
   (src/pages/Ramo.jsx) mostra todas; ramo novo é uma entrada aqui e outra em
   shared/ramos.js (endereço e título para o Google).
   -------------------------------------------------------------------------
   Só entra o que o sistema faz hoje (docs/FUNCIONALIDADES.md do
   Sistema-Gerenciamento-Estoque). NFC-e sempre "em fase de testes" e 99Food
   sempre "em breve": tests/site-promessas.test.js confere. As imagens são
   telas reais já usadas no site, com dados de exemplo.

   `dores` e `mudancas` andam em par, na mesma ordem. A tela do computador abre
   a página e as do celular ficam ao lado das funções; `abreComCelular` troca
   as duas de lugar.
   ========================================================================= */

import { PLAN } from '../../shared/plan.js';
import { RAMOS_NAV } from '../../shared/ramos.js';
import { OFFLINE_NOTE, PRODUCT, TOUR } from './product.js';

const tela = (id) => ({ base: `/sistema/${id}`, alt: TOUR.find((item) => item.id === id).alt });

const NFCE = {
  q: 'O sistema emite nota fiscal (NFC-e)?',
  a: 'A emissão de NFC-e está em fase de testes. Hoje o caixa imprime o comprovante não fiscal. Se você precisa emitir nota pelo sistema desde o primeiro dia, fale com a gente antes de assinar.',
};

const CONTEUDO = {
  'restaurante-e-lanchonete': {
    title: 'Sistema para restaurante e lanchonete, da mesa ao caixa.',
    lead: 'O garçom lança o pedido pelo celular, a cozinha recebe na hora e o caixa já encontra a conta pronta.',
    dores: [
      'Pedido anotado no papel e digitado de novo no caixa.',
      'Conta dividida na calculadora, com fila esperando.',
      'Pedido de aplicativo e de WhatsApp, cada um numa tela.',
      'Ingrediente que acaba no meio do movimento sem ninguém ver.',
    ],
    mudancas: [
      'O pedido sai do celular do garçom direto para a cozinha e para a comanda.',
      'Dinheiro, Pix e cartão na mesma venda, com o troco calculado.',
      'iFood, WhatsApp e telefone na mesma Central de Delivery. 99Food em breve.',
      'A ficha técnica mostra quantas porções o estoque ainda permite.',
    ],
    funcoes: [
      { title: 'Mesas e comandas no celular', text: 'O mapa mostra mesa ocupada, pedido na cozinha e conta pedida. É o app Todai Equipe.' },
      { title: 'Cozinha organizada', text: 'Novos, em preparo e prontos, num tablet ou no computador, com alerta de atraso.' },
      { title: 'Lanche do jeito do cliente', text: 'Ponto da carne, adicionais e combos montados por etapas, com preço e estoque de cada item.' },
      { title: 'Delivery', text: 'Você aceita ou recusa o pedido, acompanha a entrega e soma a taxa sem redigitar.' },
      { title: 'Ficha técnica', text: 'Custo e margem de cada prato a partir dos ingredientes.' },
      { title: 'Item cancelado não some', text: 'Fica registrado com o motivo e quem cancelou, e o administrador recebe um aviso.' },
    ],
    principal: tela('comandas'),
    celulares: [
      { base: '/celular/mesas', alt: 'Mapa de mesas no app Todai Equipe.' },
      { base: '/celular/comanda', alt: 'Comanda de uma mesa no app, com o botão Enviar à cozinha.' },
    ],
    legendaCelular: 'O mapa de mesas e o pedido que o garçom envia à cozinha.',
    faq: [
      { q: 'O garçom precisa de um aparelho especial?', a: 'Não. O app abre no navegador do celular ou do tablet, Android ou iPhone. Cada pessoa entra com o próprio PIN.' },
      { q: 'Funciona com o iFood?', a: 'Você conecta a conta oficial da loja por um código, e os pedidos entram na Central de Delivery. A 99Food vem em breve.' },
      NFCE,
    ],
  },

  'acai-e-sorveteria': {
    title: 'Sistema para açaí e sorveteria, do copo montado ao caixa.',
    lead: 'O atendente segue as etapas do copo, o preço se ajusta sozinho e a balança manda o peso para a venda.',
    dores: [
      'Adicional cobrado errado, porque o preço muda com o tamanho.',
      'Pote pesado na balança e valor digitado à mão.',
      'Ninguém lembra quantos adicionais eram grátis.',
      'Cobertura que acaba no sábado e só se descobre com o cliente na frente.',
    ],
    mudancas: [
      'O mesmo adicional tem um preço para cada tamanho de copo.',
      'O peso lido na balança já entra na venda com o valor certo.',
      'Regras como “3 grátis, depois R$ 2” ficam no cadastro, não na memória.',
      'Cada adicional tem o próprio estoque, com aviso quando está baixo.',
    ],
    funcoes: [
      { title: 'Montagem por etapas', text: 'Tamanho, frutas, caldas e coberturas, uma tela por vez, com mínimo e máximo de escolhas.' },
      { title: 'Venda por peso', text: 'Balança Toledo Prix 3 Fit ligada ao caixa. Também dá para vender pelo valor: “quero R$ 10”.' },
      { title: 'Preço por tamanho', text: 'O caixa escolhe o copo e os adicionais passam a custar o valor daquele tamanho.' },
      { title: 'Estoque dos adicionais', text: 'Baixa junto com a venda, com quantidade mínima e aviso do que está acabando.' },
      { title: 'Balcão e comanda', text: 'A venda rápida fica sempre aberta, e as comandas guardam quem consome no local.' },
      { title: 'Delivery', text: 'Pedidos do iFood e os que chegam por WhatsApp ou telefone na mesma fila.' },
    ],
    principal: tela('balanca'),
    abreComCelular: true,
    celulares: [
      { base: '/celular/estoque', alt: 'Lista de estoque no app, com copos de açaí de vários tamanhos e aviso de estoque baixo.' },
      { base: '/celular/pix', alt: 'Pagamento em Pix no app, com o valor da venda e o QR Code.' },
    ],
    legendaCelular: 'O estoque de cada copo e o pagamento em Pix, no celular.',
    faq: [
      { q: 'Qual balança funciona?', a: 'A Toledo Prix 3 Fit, ligada ao computador pela porta serial ou por um adaptador USB. Outros modelos ainda não são atendidos. Sem balança, o caixa digita o peso ou o valor.' },
      { q: 'Dá para copiar as etapas de um copo para outro?', a: 'Sim. Você duplica o produto ou copia as etapas de outro, e muda só o que for diferente.' },
      NFCE,
    ],
  },

  'mercado-e-mercearia': {
    title: 'Sistema para mercado e mercearia, do leitor ao fechamento.',
    lead: 'Passe o código de barras, receba e chame o próximo. O estoque baixa junto e o sistema avisa o que repor.',
    dores: [
      'Fila parada enquanto alguém procura o preço.',
      'Produto que vence na prateleira sem ninguém perceber.',
      'Fiado no caderno, sem saber quem deve e desde quando.',
      'Compra feita no olho: sobra de um lado e falta do outro.',
    ],
    mudancas: [
      'O leitor lança o item, e a busca acha pelo nome ou pelo código.',
      'Lotes com validade e aviso do que está para vencer.',
      'Cada cliente com limite, vencimento e pagamento parcial registrados.',
      'Previsão do que vai faltar e quantidade sugerida para repor.',
    ],
    funcoes: [
      { title: 'Caixa rápido', text: 'Campo grande para o leitor, total em destaque e atalhos: dá para vender sem o mouse.' },
      { title: 'Venda por peso e etiqueta', text: 'Lê a etiqueta impressa pela balança ou o peso da Toledo Prix 3 Fit ligada ao caixa.' },
      { title: 'Estoque e reposição', text: 'Estoque mínimo por produto, inventário por contagem e aviso de preço abaixo do custo.' },
      { title: 'Compras pela nota', text: 'O XML da nota da distribuidora vira entrada de estoque, com conferência antes de gravar.' },
      { title: 'Fiado controlado', text: 'Quem deve, quanto e há quantos dias, com recibo de cada pagamento.' },
      { title: 'Vários caixas', text: 'Cada caixa abre, vende e fecha separado, com a sobra ou a falta calculada.' },
    ],
    principal: tela('estoque'),
    celulares: [{ base: '/celular/painel', alt: 'Painel no app com as vendas do dia, contas vencidas e lotes vencendo.' }],
    legendaCelular: 'As vendas do dia e o que pede atenção, no celular.',
    faq: [
      NFCE,
      { q: 'Preciso cadastrar todos os produtos à mão?', a: 'Não. Você importa a lista por planilha (Excel ou CSV), com prévia antes de gravar, ou cadastra pela nota da distribuidora em XML.' },
      { q: 'Quantos caixas posso ter?', a: `O plano inclui ${PLAN.includedDevices} computador, e cada computador a mais entra na mensalidade. Pelo site dá para assinar com até ${PLAN.maxDevices}.` },
    ],
  },

  'pet-shop-barbearia-e-salao': {
    title: 'Sistema para pet shop, barbearia e salão, com agenda e caixa.',
    lead: 'Horário marcado, serviço feito e pagamento recebido no mesmo lugar em que você vende os produtos da prateleira.',
    dores: [
      'Dois clientes marcados no mesmo horário.',
      'Mensagem à noite pedindo vaga, respondida só no dia seguinte.',
      'Preço e tempo do banho calculados de cabeça, conforme o porte.',
      'Comissão somada à mão no fim do mês.',
    ],
    mudancas: [
      'O sistema não deixa marcar dois serviços no mesmo profissional e horário.',
      'Com a página de pedidos, o cliente pede o horário pelo site e você confirma.',
      'Cada serviço tem preço e duração por porte do pet.',
      'As regras de comissão ficam cadastradas, e a apuração sai pronta.',
    ],
    funcoes: [
      { title: 'Agenda por profissional', text: 'Dia, semana e mês, com jornada, pausas, folgas e os horários livres em botões.' },
      { title: 'Banho e tosa', text: 'Pets na ficha do cliente e serviço por porte: pequeno, médio ou grande.' },
      { title: 'Agendamento pelo site', text: 'Faz parte do adicional Página de pedidos. Você confirma, recusa ou remarca.' },
      { title: 'Sinal e pagamento', text: 'Receba sinal, parte ou tudo. O valor entra na hora no caixa aberto.' },
      { title: 'Produtos no mesmo caixa', text: 'Ração, pomada e shampoo com código de barras, estoque e aviso de reposição.' },
      { title: 'Equipe', text: 'Comissões, ponto e o que cada pessoa pode ver ou fazer.' },
    ],
    principal: tela('caixa'),
    celulares: [
      { base: '/celular/agenda-servicos.webp', alt: 'Página de agendamento de um pet shop, com os serviços e os preços.' },
      { base: '/celular/agenda.webp', alt: 'O dia escolhido e os horários livres, com o serviço, o preço e a duração.' },
    ],
    abreComCelular: true,
    legendaCelular: 'A página em que o cliente escolhe o serviço, o dia e o horário.',
    faq: [
      { q: 'O cliente consegue marcar sozinho?', a: 'Consegue pedir o horário pela página da loja, que é um adicional pago à parte. O horário só vale depois que você confirma, a não ser que ligue a confirmação automática.' },
      { q: 'Serve para outros serviços com hora marcada?', a: 'Sim. O sistema já vem com modelos para barbearia, estúdio de beleza e pet shop, e você cadastra os seus próprios serviços, com duração e preço.' },
      NFCE,
    ],
  },
};

const COMUNS = [
  { q: 'E se a internet cair?', a: OFFLINE_NOTE.replace('Sem internet? ', '') },
  {
    q: 'O que preciso para começar?',
    a: `Um computador com ${PRODUCT.platform}. A instalação é obrigatória e cobrada à parte, uma única vez. O valor depende do número de computadores.`,
  },
];

/** Todos os ramos, na ordem do menu. */
export const RAMOS = RAMOS_NAV.map((nav) => {
  const conteudo = CONTEUDO[nav.slug];
  return { ...nav, ...conteudo, faq: [...conteudo.faq, ...COMUNS] };
});
