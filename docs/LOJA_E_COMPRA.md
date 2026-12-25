# Loja do TODAI no site

O site deixou de ser só portfólio: a home vende o sistema e existem páginas para
comprar, receber e entender o produto. Este documento descreve o que existe, de
onde vem cada informação e o que ainda falta.

## Páginas

| Rota | Arquivo | O que faz |
| --- | --- | --- |
| `/` | `src/pages/Home.jsx` | Início do produto (`Hero`), o sistema (`Product`), preço (`Pricing`) e, abaixo, os serviços sob medida |
| `/sistema/<ramo>` | `src/pages/Ramo.jsx` | O sistema para um ramo de loja: ver "Páginas por ramo" |
| `/assinar` | `src/pages/Assinar.jsx` | **Compra principal** (Asaas, decisão de 23/12/2026): todo botão de compra leva para cá. Ver `ASSINATURA_ASAAS.md` |
| `/trocar-cartao/<código>` | `src/pages/TrocarCartao.jsx` | O cliente troca o cartão da assinatura pelo link que recebeu. Ver `ASSINATURA_ASAAS.md` |
| `/comprar` | `src/pages/Buy.jsx` | Compra secundária, pelo Mercado Pago (link só no cartão de preço); manda os dados ao servidor e leva o cliente ao Mercado Pago |
| `/obrigado` | `src/pages/ThankYou.jsx` | Para onde o Mercado Pago devolve o cliente; só explica o que vem a seguir |
| `/baixar` | `src/pages/Download.jsx` | Download e instruções de instalação |
| `/termos` | `src/pages/Terms.jsx` | Termos de uso |
| `/privacidade` | `src/pages/Privacy.jsx` | Política de privacidade (LGPD) |
| `/minha-licenca` | `src/pages/MyLicense.jsx` | Área do cliente comprador: licença, vencimento e computadores |

As páginas internas usam `src/components/SiteShell.jsx` (cabeçalho e rodapé simples);
a home mantém o cabeçalho próprio com as âncoras de seção.

## Páginas por ramo

Feitas para quem procura no Google "sistema para restaurante", "sistema para açaí" e parecidos. É uma página só, com os dados de
cada ramo:

- `shared/ramos.js`: endereço, nome no menu, título e descrição do Google. Daqui saem as rotas, o sitemap, o submenu "Sistema", o
  rodapé e os cartões "Veja no seu ramo" (início e `/sistema`).
- `src/data/ramos.js`: dores, o que muda, funções, telas e dúvidas. Só o que o sistema faz hoje.

Ramo novo: uma entrada em cada arquivo, com o mesmo `slug`. `tests/ramos.test.js` confere título, sitemap, menu, imagens e as frases
de NFC-e e 99Food. As telas da agenda (`public/celular/agenda*.webp`) são a página `/l/petshop-demo/agendar` rodando com a API falsa
de `scripts/mock-portal-api.mjs`.

## Depoimentos

A seção só aparece com depoimento autorizado pelo cliente. Ver [`DEPOIMENTOS.md`](DEPOIMENTOS.md).

## Fluxo da compra

1. `/comprar` valida no navegador (CPF/CNPJ pelo mesmo `shared/taxId.js` do servidor)
   e envia `POST /api/checkout` com `companyName`, `contactName`, `taxId`, `email`,
   `phone`, `devices` e `acceptTerms`.
2. O servidor (`server/services/checkout.js`) valida de novo, limita a 5 pedidos
   por 10 minutos e chama a API de licenciamento. Resposta: `{ checkoutUrl }`.
3. A página só segue para `checkoutUrl` se for `https:`. Erros 400 viram mensagem
   por campo; 409 (documento que já é cliente: mensagem neutra, e a API manda o link da Minha licença ao e-mail do cadastro), 429 e 503 viram um aviso no topo.
4. Pago o plano, o Mercado Pago devolve o cliente em `/obrigado`. **Quem libera a
   licença e manda o e-mail é a API** (webhook + entrega automática), nunca o site.

## Minha licença (área do comprador)

Não há senha nem conta do site para o comprador. O fluxo:

1. O cliente informa CPF/CNPJ e e-mail em `/minha-licenca`; o site chama
   `POST /api/account/access-link` (limite de 5 pedidos em 10 minutos por visitante).
2. O servidor repassa à API (`/api/v1/site/account/access-link`). Se documento e
   e-mail baterem com um cliente ativo, a API manda ao e-mail cadastrado um link
   `https://SEUDOMINIO/minha-licenca#acesso=<token>` que vale 30 minutos. A
   resposta é sempre a mesma, para não revelar quem é cliente.
3. Aberto o link, a página tira o token da barra de endereço, guarda-o só na aba
   (`sessionStorage`) e chama `POST /api/account/summary`, que a API responde com
   empresa, situação da licença, pago até, computadores ativados, plano e próxima
   cobrança. Quem paga no cartão do Asaas também troca o cartão por ali (`ASSINATURA_ASAAS.md`).
4. Token vencido ou adulterado: a página volta ao formulário pedindo um link novo.

Por que link por e-mail e não a conta do site: o cadastro do site não confere o
e-mail, então qualquer pessoa poderia criar uma conta com o e-mail de um cliente e
ver a licença dele. Receber o e-mail é a prova de identidade.

Observação: o cadastro de conta do site agora também é conferido por pessoas: fica pendente
até o admin autorizar no Panel (`docs/APROVACAO_CLIENTES.md`). A compra em si continua sem conta.

Testes: `tests/server/account.test.js` (site) e `CustomerAccessTests` (API).
Conferido no navegador com uma API falsa: formulário, link com token, resumo,
token saindo da barra de endereço, temas claro e escuro e 375 px. Falta a prova com
a API real, o PostgreSQL e o envio de e-mail (ver `PENDENCIAS.md` do painel, P-016).

## Instalação obrigatória

Decisões do dono em 25/12/2026. A instalação é obrigatória, custa R$ 550 (preço negociável), é paga uma única vez e não muda com o número
de computadores. Em `/assinar` ela entra **junto com a primeira cobrança**: a tela mostra "Hoje" (mensalidade ou anuidade mais instalação)
e "Depois" (só a mensalidade, com a data). Em `/comprar` (Mercado Pago) a cobrança é só da mensalidade, e a instalação é paga à parte.
Os textos ficam em `shared/plan.js`: `INSTALL_NOTE` (assinar), `INSTALL_NOTE_SEPARATE` (`/comprar` e `/obrigado`) e `INSTALL_DONE_NOTE`
(depois de assinar).

Contrato com a API de licenciamento:

- A cotação devolve `installAmount` (quanto de instalação entra na primeira cobrança), `installNegotiated`, `firstChargeAmount` (total de
  hoje; `amount` é só o recorrente), `options.installPrice` (preço normal) e `options.available`.
- A compra manda `installPrice`, o valor que a pessoa viu. O servidor do site **sempre** manda o campo (0 se faltar), porque a API só cobra
  a instalação quando ele vem e recusa valor diferente. Recusado, o site responde 409 `INSTALACAO_MUDOU`; a tela cota de novo, mostra o
  aviso e espera a pessoa confirmar.
- **Valor negociado:** o link `/assinar?oferta=<código>` (até 200 caracteres, `A-Z a-z 0-9 . _ -`) manda `installOffer` na cotação e na
  compra. Vencido ou inválido, a cotação volta com o preço normal e `offerExpired: true`, e a tela avisa com link do WhatsApp; na compra,
  vira 409 `OFERTA_VENCIDA`. Nos dois 409 o servidor do site esvazia o cache da cotação.
- **Assinatura desligada:** com `options.available: false`, `/assinar` não mostra formulário, só o aviso com o WhatsApp e o link para
  `/comprar`. API antiga, sem o campo, conta como disponível; se ela também não mandar `installAmount`, a tela mostra a instalação como
  paga à parte. Com a API fora do ar, a cotação estimada soma os R$ 550 ao valor de hoje e não sabe dizer se a assinatura está desligada.

## Cancelamento e devolução

Decisão do dono em 25/12/2026, no mensal e no anual: não há período de teste sem pagar. O cliente assina e paga; se cancelar em até 7 dias
da assinatura, recebe tudo de volta, mensalidade e instalação. Depois disso, as próximas cobranças param e a loja usa até o fim do que
pagou, sem devolução. A frase de divulgação é `REFUND_PITCH` ("7 dias para testar: se não gostar, devolvemos tudo") e o texto curto da regra
é `CANCEL_NOTE`, ambos em `shared/plan.js`; o completo está na seção 7 dos termos. `tests/site-promessas.test.js` impede que o site volte a
prometer teste sem cobrança. "Minha licença" ainda entende `trialUntil`, para uma licença antiga (`src/utils/licensePayment.js`).

A devolução é feita pela equipe, a pedido (WhatsApp ou e-mail); o site não estorna nada sozinho.

## Buscadores e cache

`sitemap.xml` e `robots.txt` saem do build (`vite.config.js`), com o endereço de `VITE_SITE_URL` e as rotas públicas de `shared/seo.js`.
Imagens e vídeos ficam um dia guardados no navegador e depois são conferidos por `ETag` (304); `/assets` fica para sempre, porque o nome
traz o hash. Só a imagem do tema em uso é baixada (`src/app/useActiveTheme.js`).

## De onde vêm os dados

- **Anual, Pix e preço dos adicionais** (`/precos`, `/sistema` e início): só da cotação da API (`src/hooks/useOffer.js`).
  Sem ela, a página não afirma anual nem Pix e o adicional aparece como "valor sob consulta".
- **Preço e limites:** `shared/plan.js` (`PLAN`). O valor cobrado é o que a API
  calcula; o do site é só estimativa na tela.
- **Textos do produto:** `src/data/product.js`. Só pode citar o que o sistema faz
  hoje (ver `Sistema-Gerenciamento-Estoque/docs/FUNCIONALIDADES.md`). NFC-e só pode
  aparecer com "em fase de testes" até ser provada em produção, e 99Food com "em breve"; há teste para isso.
- **Link do instalador:** variável `VITE_INSTALLER_URL`, lida no build. Em branco, a
  página `/baixar` diz que o link chega por e-mail.
- **Contato e marca:** `src/data/company.js`.

## Visual e temas

O site tem tema escuro e tema claro. Sem escolha do visitante, segue o tema do
sistema (Windows/celular); o botão de tema (sol, lua ou monitor) no cabeçalho de
todas as páginas e no painel alterna sistema → claro → escuro e guarda a escolha
no navegador (`todai-theme`; a chave antiga `oliver-theme` é passada para a nova na primeira visita).

Como funciona:

- `src/styles/tokens.css` define todas as cores. O bloco `:root` é o escuro; o
  claro redefine os mesmos nomes em `@media (prefers-color-scheme: light)` (sem
  escolha) e em `:root[data-theme="light"]` (escolha explícita).
- Paleta TODAI (decisão do dono, 05/11/2026): preto e branco, com azul como acento,
  no lugar do verde da marca Oliver. Os tokens de acento são `--accent-300` (azul
  bebê claro), `--accent-400` (azul bebê), `--accent-500` (azul normal, fundo dos
  botões, com texto branco) e `--accent-600` (azul escuro), mais `--accent-soft`,
  `--accent-line` e `--accent-glow`. No escuro o fundo é preto e os cartões têm um
  fundo azul-escuro (`--bg-elev*`); no claro o acento vira `#1d4ed8` para manter o
  contraste. Vermelho (`--danger-*`) e âmbar (`--warn-fg`) ficam só para erro e
  aviso; informação (`--info-fg`, `.status--info`) é neutra, para não competir com o
  azul de ação. As imagens em `public/projects/`, o `favicon.svg` e a
  `og-image.png` (`node scripts/generate-og.mjs`) seguem o mesmo azul.
- Camadas translúcidas usam `rgba(var(--ink), alfa)`: a "tinta" é branca no escuro
  e quase preta no claro. Sombras usam `--shadow-rgb` e `--shadow-k`.
- `public/theme-init.js` aplica a escolha antes da primeira pintura (arquivo
  separado porque a CSP não aceita script inline); `src/app/theme.js` e
  `src/components/ThemeToggle.jsx` cuidam das trocas.
- Regra para CSS novo: nenhuma cor solta. Use os tokens; se faltar um, crie-o nos
  dois temas.

Conferido no navegador em 1280 px e 375 px, nos dois temas.

## Textos legais

`/termos` e `/privacidade` descrevem só o que o sistema e o contrato fazem hoje.
O dono aprovou os textos em 19/10/2026 sem revisão jurídica. A razão social sai de
`LEGAL_NAME` em `src/data/company.js` (hoje igual ao nome da empresa); CNPJ e
endereço entram no mesmo arquivo e na seção 1 dos termos quando existirem.
Qualquer dado novo coletado pelo site ou pelo sistema exige atualizar a política
de privacidade na mesma tarefa.
