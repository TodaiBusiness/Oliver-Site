/* =========================================================================
   Páginas por ramo (/sistema/<slug>): endereço, nome no menu e o título e a
   descrição que o Google mostra. O conteúdo da página fica em
   src/data/ramos.js; aqui só entra o que o servidor também usa (shared/seo.js).
   ========================================================================= */

export const RAMOS_NAV = Object.freeze([
  {
    slug: 'restaurante-e-lanchonete',
    to: '/sistema/restaurante-e-lanchonete',
    label: 'Restaurante e lanchonete',
    hint: 'Mesas, comandas no celular, cozinha e delivery.',
    seo: {
      title: 'Sistema para restaurante e lanchonete: mesas e comandas | TODAI',
      description:
        'O garçom lança o pedido no celular, a cozinha recebe na hora e o caixa divide a conta. Comandas, delivery, estoque e financeiro no mesmo sistema.',
    },
  },
  {
    slug: 'acai-e-sorveteria',
    to: '/sistema/acai-e-sorveteria',
    label: 'Açaí e sorveteria',
    hint: 'Copo montado por etapas e venda por peso.',
    seo: {
      title: 'Sistema para açaí e sorveteria: venda por peso e montagem | TODAI',
      description:
        'Monte o copo por etapas, com adicionais grátis e preço por tamanho, e venda por peso com a balança ligada ao caixa. Estoque de cada adicional incluído.',
    },
  },
  {
    slug: 'mercado-e-mercearia',
    to: '/sistema/mercado-e-mercearia',
    label: 'Mercado e mercearia',
    hint: 'Leitor, balança, validade e fiado.',
    seo: {
      title: 'Sistema para mercado e mercearia: caixa e estoque | TODAI',
      description:
        'Caixa rápido com leitor de código de barras, venda por peso, estoque mínimo, lotes e validade, compras e fiado controlado. Roda no Windows.',
    },
  },
  {
    slug: 'pet-shop-barbearia-e-salao',
    to: '/sistema/pet-shop-barbearia-e-salao',
    label: 'Pet shop, barbearia e salão',
    hint: 'Agenda por profissional, sinal e comissão.',
    seo: {
      title: 'Sistema para pet shop, barbearia e salão com agenda | TODAI',
      description:
        'Agenda por profissional com horários livres, banho e tosa por porte, sinal, comissões e a venda de produtos no mesmo caixa.',
    },
  },
]);
