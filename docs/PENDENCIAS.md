# Pendências do site TODAI (repositório Oliver-Site)

Registro único de tudo o que ficou para depois neste projeto. Uma pendência resolvida não é apagada: ela vai para
`Resolvidas`, com a data e o que foi feito. Os identificadores nunca são reaproveitados.

## Abertas

### Fase Hostinger

- **P-094** · 2026-12-23 · **O site no ar ainda aponta para o domínio antigo.** Em `https://todaibusiness.com/`, o `canonical`, o `og:url`,
  a imagem de prévia e o e-mail de contato saem com `todai.com.br`: o Google é orientado a indexar outro endereço e o cliente escreve
  para o e-mail antigo. O código já usa o domínio novo; quem manda o valor velho são as variáveis do repositório no GitHub, que a IA não
  consegue ler nem mudar (403). **Falta o dono:** (1) garantir que `vendas@todaibusiness.com` recebe e-mail (P-275 do Panel-Desktop: o
  domínio está sem MX); (2) em Settings → Secrets and variables → Actions → Variables, pôr `VITE_SITE_URL=https://todaibusiness.com` e
  `VITE_COMPANY_EMAIL=vendas@todaibusiness.com`; (3) rodar `publicar-imagem-site` e publicar com o `Publicar.cmd`.

- **P-017** · 2026-11-05 · **Tirar a tag dupla `oliver-site` do fluxo de imagem.** Desde a P-016 o
  `publicar-imagem-site` publica a mesma imagem como `todai-site` e `oliver-site`, porque o `docker-compose` da VPS
  (`Panel-Desktop/deploy/hostinger`) ainda baixa `oliver-site`. Quando o Panel-Desktop passar a usar `todai-site` e isso
  estiver na VPS, apagar a segunda linha de `tags:` e, depois, o pacote `oliver-site` do GHCR.

### Panel e administração

- **P-090** · 2026-11-16 · **Etapa 2 do Panel: 2FA e telas de clientes/projetos/auditoria.** As conversas com clientes já são
  respondidas pelo Panel (`/api/service/*`, etapa 1). Faltam no Panel o 2FA dos administradores (hoje só existe no /admin do site) e as
  telas de clientes, projetos do site e auditoria. O `/admin` do site está **desligado por flag** (`SITE_ADMIN_ENABLED=false`, padrão):
  só ligar de novo como reserva/rollback. Também: usuário de sistema "TODAI Atendimento" é criado pela migração; definir a mesma
  `SITE_SERVICE_API_KEY` no site e na API do Panel.

- **P-091** · 2026-11-17 · **Projetos do site no Panel: upload de imagem e ordenação manual.** A tela "Site" do Panel
  gerencia projetos por `/api/service/projects`, mas `image` é só uma URL de texto (sem upload/armazenamento de imagem de projeto) e a
  ordem é fixa (destaque, depois mais recente). Falta: upload de imagem validado por conteúdo (como o do chat) e ordem manual.
  Detalhe: link inválido vira `null` sem erro (regra antiga mantida); `image` e `link` vazios vêm como `null` na resposta.

- **P-092** · 2026-11-17 · **Caixa de conversas do Panel: busca, arquivar, feed de mudanças e modelos (`site-svc`).** Implementado em
  `/api/service/*` (ver `docs/SEGURANCA.md`). Limites conhecidos: (a) a busca de texto é `LIKE '%termo%'` (varre as mensagens; ok para
  dezenas de milhares, depois pedir índice trigram/full-text) e no SQLite de desenvolvimento `LIKE` só ignora caixa de letras ASCII,
  enquanto no Postgres (`ILIKE`) também ignora caixa de acentuadas; nenhum dos dois ignora acento (`acao` não acha `ação`); (b) o feed
  `changes` usa cursor de tempo (ms) com sobreposição de 2 s, então o mesmo id pode repetir (o Panel deve tratar como idempotente), e com
  200+ mudanças no mesmo milissegundo (só em carga sintética) o excedente é perdido; (c) o limite de 50 modelos é conferido na própria
  instrução `INSERT`, mas no Postgres duas criações simultâneas no limite podem passar de 50 em 1; (d) variáveis `{nome}`/`{assunto}` dos
  modelos são só texto para o site (o Panel as substitui). A mensagem nova do cliente desarquiva sozinha (`messages.create`).

### Segurança da conta

- **P-019** · 2026-11-16 · **Fechar as pontas da segurança de contas (2FA, recuperação de senha, sessões).** O servidor já tem tudo
  (ver `docs/SEGURANCA.md`); falta, por ordem:
  **Conferido no código em 21/12/2026:** os itens 1, 2 e 3 estão feitos (rotas e link "Segurança" nos dois menus em
  `src/App.jsx`, `ClientLayout.jsx` e `AdminLayout.jsx`; o Netlify saiu do repositório em 01/12/2026; os três caminhos estão em
  `PRIVATE_PREFIXES`). Falta só o que depende do dono: itens 4 e 5 (e o 6, opcional).
  1. **Ligar as telas** no `src/App.jsx`: `/esqueci-senha` (`ForgotPassword`), `/redefinir-senha` (`ResetPassword`) e
     `seguranca` dentro de `/cliente` e `/admin` (`SecuritySettings`), mais o link "Segurança" nos dois menus laterais.
  2. **Netlify:** `netlify/functions/api.js` ignora `result.headers` da API em respostas JSON (só repassa `Set-Cookie`), então lá
     faltam `Cache-Control: no-store`, `Retry-After` e CORP. No `server.js` (Render/VPS) já saem. Copiar todos os cabeçalhos do resultado.
  3. **Analytics:** acrescentar `/redefinir-senha`, `/esqueci-senha` e `/login` a `PRIVATE_PREFIXES` em `src/app/PageTracker.jsx`.
     (O token do link vai no fragmento `#token=`, que nunca sai do navegador; o caminho em si não é segredo, só ruído.)
  4. **Provedor de e-mail:** criar a conta no Resend, verificar o domínio e definir `RESEND_API_KEY` e `MAIL_FROM` (sem isso, em
     produção `POST /api/auth/forgot` responde 503). `SESSION_SECRET` (32+ caracteres) também precisa existir em produção
     para o 2FA do administrador ser ativado; no `render.yaml` ele ainda está documentado como "reservado".
  5. **Ativar o 2FA do administrador** em Segurança e remover `ADMIN_INITIAL_PASSWORD` do ambiente.
  6. **Opcional:** QR code na ativação do 2FA (hoje o painel mostra a chave para digitar e um link `otpauth://`; um gerador de QR
     próprio ou uma biblioteca nova exigiria decisão); tornar o 2FA obrigatório para ADMIN depois que todos o tiverem ativado;
     testar o SQL novo em um Postgres real (os testes rodam em SQLite).

### Depende do dono

- **P-095** · 2026-12-23 · **CNPJ e endereço da empresa no site.** O site cobra no cartão e não mostra nenhum dos dois; o Decreto
  7.962/2013 pede os dois em local visível no comércio eletrônico (confirmar com o contador). `src/data/company.js` também usa "Ltda" sem
  CNPJ. Falta o dono informar CNPJ e endereço; a IA põe no rodapé e na seção 1 dos termos.

- **P-093** · 2026-11-17 (estava com o número P-092, repetido; renumerada em 23/12/2026) · **Prazos de guarda e revisão jurídica da política de privacidade.** A página `/privacidade` (versão de
  17/11/2026) passou a listar com exatidão cookies, armazenamento do navegador e dados de segurança. Valores reais do código:
  estatísticas 400 dias; sessão até 8 h (ociosidade 30 min cliente / 15 min admin); tentativas de login 15 min; auditoria com IP e user
  agent 365 dias (`AUDIT_RETENTION_DAYS`). **A definir pelo dono, com assessoria jurídica:** prazo de guarda do cadastro, pedidos de
  orçamento, mensagens do chat (e imagens) e dados de compra; a página diz "a definir" nesses itens. O texto também precisa de revisão
  por profissional jurídico (não afirma base legal nem conformidade). Quando a política mudar de forma que afete cookies, subir
  `CONSENT_VERSION` em `src/utils/consent.js` (a faixa volta a perguntar).

- **P-018** · 2026-11-05 · **Nome do repositório no GitHub.** O repositório ainda se chama `Oliver-Site`
  (`TodaiBusiness/Oliver-Site`); o código e a documentação já são TODAI. Renomear é no GitHub (**Settings → General →
  Repository name**) e só o dono pode decidir e fazer: o GitHub redireciona o endereço antigo, mas o guia da Hostinger, o
  `git clone` da VPS e os clones locais precisam do nome novo depois.

- **P-020** · aberta em 17/11/2026 · Cliente que perdeu o celular e os códigos de recuperação do 2FA não tem autoatendimento (não há
  e-mail de reset, de propósito). Hoje a equipe roda `scripts/admin-2fa-reset.mjs <e-mail>`; falta um botão de reset no Panel
  (com identificação do cliente e auditoria).

## Testes sugeridos ao usuário

- **P-096** · 2026-12-23 · **Uma assinatura real de ponta a ponta em `/assinar`.** Com `Asaas__Enabled=true` na API, assinar com um cartão
  de verdade, 1 computador. Conferir: resumo com a instalação à parte, e-mail com o código, "Minha licença" ativa e o pagamento no Panel.
  Depois cancelar e ver se a loja continua liberada até o fim do mês pago. Defeito: qualquer passo que não aconteça em até 10 minutos.

- **P-098** · 2026-12-24 · **Compra nova no Asaas de teste (sandbox), antes de vender.** Em `/assinar`, uma de cada: teste grátis no cartão,
  mensal no Pix, anual, e uma com adicional. Depois, em "Minha licença", trocar o cartão. Conferir no painel do Asaas o valor, a data da
  próxima cobrança e que nada foi cobrado no teste grátis. É defeito: cobrança a mais, data diferente da tela, Pix pago que não libera.

## Resolvidas

- **P-099** · aberta e resolvida em 2026-12-24 · **O teste grátis podia abrir sem a pessoa ver.** O site antigo não avisa a API que não conhece
  o teste, e a API nova o abriria assim mesmo: o cliente via erro e o cartão ficava cadastrado. → O teste só existe com `trial=true`, que o
  site manda apenas quando a tela mostrou o teste. Conferido nos testes e com o site ligado à API.
- **P-097** · aberta e resolvida em 2026-12-23 · **Análise final do site.** → (1) Termos e privacidade citam o Asaas e dizem que o cartão
  digitado em `/assinar` passa pelo servidor sem ser gravado; antes negavam. (2) NFC-e aparece como "em fase de testes" e 99Food como "em
  breve". (3) Instalação obrigatória, a partir de R$ 550, avisada em `/assinar`, `/comprar`, na confirmação e nos termos (decisão do
  dono). (4) Todo botão de compra leva a `/assinar`; `/comprar` (Mercado Pago) fica só como link secundário nos preços (decisão do dono).
  (5) "Minha licença" com limite de 10 aberturas por minuto por visitante. (6) `/assinar`: 8 tentativas em 10 minutos (eram 3), e o 429
  da API deixou de parecer site fora do ar. (7) `/esqueci-senha` e `/redefinir-senha` não respondem mais 404. (8) `ETag` com 304 e um dia
  de guarda para imagens; só a imagem do tema em uso é baixada. (9) 7 dias sem internet (o site dizia 72 horas), valor único em
  `shared/plan.js`. (10) `sitemap.xml` e `robots.txt` gerados no build. (11) Painel, área do cliente, `/assinar` e `/sistema/pdv` saem do
  pacote principal (683 → 544 KB). Conferido: `npm test` 622/622 (`tests/site-promessas.test.js` é novo), build, servidor local e
  capturas nos dois temas, no celular e no computador.

- **P-001** · aberta em 2026-10-19 · resolvida em 2026-12-23 · **O site não vende o produto.** A home é um portfólio de agência. Faltam:
  - preço e planos;
  - checkout;
  - download do instalador;
  - área do cliente com licença.

  O usuário decidiu:
  - produto em primeiro lugar e serviços depois;
  - compra automática pelo Mercado Pago;
  - hospedagem numa VPS da Hostinger.

  O plano completo está no `PLANO_LANCAMENTO.html` (em `Documentos\Claude-HTML\Panel-Desktop`), nas fases F3, F4 e F5.

  **Andamento (19/10/2026):** o servidor tem o checkout e a interface existe: início do produto, preço, `/comprar`,
  `/obrigado`, `/baixar`, `/termos` e `/privacidade` (ver `docs/LOJA_E_COMPRA.md`). A área do comprador também existe
  (`/minha-licenca`, P-009). Falta a prova da compra de ponta a ponta com o Mercado Pago (P-005 e `docs/COMPRA_AUTOMATICA.md`).

  → Conferido no ar em 23/12/2026: preço, `/assinar`, `/comprar`, `/baixar`, `/minha-licenca` e cotação real da API. A prova de uma
  compra real virou a P-096.

- **P-012** · aberta em 2026-10-27 · resolvida em 2026-12-23 · **Publicar o site na Hostinger.** Hoje ele roda no Render (`oliver-imports-site.onrender.com`); o dono vai
  hospedá-lo na Hostinger (VPS KVM 1 e plano de sites, decisão de 27/10/2026), junto da API de licenças e do painel. O ramo
  `claude/site-visitantes` (registro de visitas, P-011) já está na `main` desde 30/10/2026 (`1ad94ba`). Na hospedagem: gerar a `ANALYTICS_READ_KEY` (mínimo 32 caracteres),
  preencher as variáveis de `docs/VISITANTES.md` e conferir que o painel mostra as visitas (P-074 do Panel-Desktop).
  **02/11/2026:** domínio decidido pelo dono: **`todai.com.br`** (site; `www` redireciona). O fluxo `publicar-imagem-site` está em
  `.github/workflows/` e, fora do Render, o servidor aceita `https://todai.com.br` e `https://www.todai.com.br` sem variável. Falta o dono
  definir `VITE_SITE_URL`, `VITE_COMPANY_EMAIL` e `VITE_INSTALLER_URL` nas variáveis do repositório e subir a VPS (passo a passo de hoje em
  `Documentos\Claude-HTML\Panel-Desktop\hostinger-hoje-todai.html`).
  **01/12/2026:** o dono decidiu não usar mais o Neon. `render.yaml`, `netlify.toml` e `netlify/functions/api.js` saíram do
  repositório, junto do fallback `RENDER_EXTERNAL_URL` em `server/http/origins.js` (produção só na VPS; em produção valem
  `ALLOWED_ORIGINS` + os domínios oficiais). Menções a Netlify/Render em documentos antigos ficam como histórico. Falta o dono
  apagar o serviço do Render (P-149 do Panel-Desktop).
  → Publicado: `https://todaibusiness.com` responde 200 pela VPS da Hostinger (conferido em 23/12/2026). O que sobrou virou a P-094.

- **P-016** · aberta em 2026-11-05 · resolvida em 2026-11-05 · **Oliver vira TODAI também por dentro, e a paleta passa a ser
  azul.** Pedido do dono: trocar Oliver, OliverImports e OliverImportsBusiness por Todai em todo o sistema, inclusive nos nomes
  técnicos, sem perder dados, e trocar o verde por azul (bebê, normal e escuro), preto e branco. → Nomes: pacote `todai-site`;
  chave do tema `todai-theme`, com a `oliver-theme` passada para a nova uma única vez (`public/theme-init.js` e
  `readTheme`, que também a apaga em `saveTheme`); chaves de sessão `todai:funil` e `todai-acesso` (vivem só na aba, não
  precisam de migração); banco local `server/data/todai.db`, mas, sem `SQLITE_FILE`, quem só tem o `oliver.db` continua com
  ele (`sqliteFilePadrao`, nada é renomeado sozinho); imagem `todai-site` publicada também como `oliver-site` (P-017);
  exemplos `todai_site`, usuário de exemplo `Todai`/`TodaiAdmin2026` do `npm run setup`, textos "API de licenças TODAI".
  Ficam de propósito: o nome do serviço no `render.yaml` (`oliver-imports-site`, senão o Render cria outro serviço) e os
  endereços reais do Render e do Neon citados no histórico. Cores: tokens `--green-*` viram `--accent-*` com a paleta azul
  (ver "Visual e temas" em `docs/LOJA_E_COMPRA.md`), brilhos fixos do CSS, SVGs dos projetos, favicon, `theme-color` e a
  `og-image.png` regenerada com o monograma "T" no lugar do chevron antigo. Conferido: `npm test` 228/228 (11 novos em
  `tests/marca-todai.test.js`: tema antigo migrado, valor inválido ignorado, `theme-init.js` rodado numa VM e a escolha do
  arquivo SQLite), `npm run build` (o único "oliver" no JavaScript é a chave antiga do tema), e no navegador com `node
  server.js`: a escolha `oliver-theme=light` virou `todai-theme=light`, o servidor abriu o `oliver.db` existente sem criar
  outro (`/api/projects` 200) e a home, o preço, os projetos e o rodapé ficaram azuis nos dois temas.

- **P-015** · aberta em 2026-11-02 · resolvida em 2026-11-02 · **Domínio, marca e logo TODAI.** Decisões do dono: domínio
  `todai.com.br`, e-mail `vendas@todai.com.br`, "tudo TODAI" no que o cliente vê e monograma "T" no lugar de "OI". → `b6ec457`
  (domínio, `Dockerfile`, `.env.example`, origens padrão fora do Render e o fluxo `publicar-imagem-site`), `6c260f3` e `6487277` (marca e
  nome do produto em títulos, SEO, telas, Termos, Privacidade e na imagem de compartilhamento, regenerada por `scripts/generate-og.mjs`),
  `55b24d8` (logo e favicon com o "T"). Conferido: `npm test` 217/217 e `npm run build` em cada etapa; o logo foi aberto como imagem.
  Ficam de propósito: chaves de `localStorage` (`oliver-*`, trocar apagaria o tema e o acesso salvos), nomes de banco e tabela e o
  usuário de exemplo do assistente de configuração.
- **P-014** · aberta em 2026-10-27 · resolvida em 2026-10-27 · Auditoria (Médio): dava para inflar as visitas e sobrecarregar o
  banco pela coleta (`Origin`/user agent forjáveis por `curl`, 120 por minuto por IP ≈ 172 mil por dia, cada user agent novo
  = visitante novo, `entry:true` inflava sessões, até 8 escritas por coleta no PostgreSQL da VPS) → teto de 30 por minuto e
  1500 por dia por IP (`createWindowCounter`, em memória), no máximo 5 visitantes novos e 30 sessões por IP por dia, coleta
  em uma única instrução com upsert em lote (SQLite e PostgreSQL), sem IP gravado; `SEGURANCA.md` corrigido (a origem só trava
  navegadores) e `VISITANTES.md` diz que os números são estimativa sujeita a forja. A função do Netlify usa o mesmo `createApp`,
  então herda tudo. Contrato do relatório inalterado (teste novo). Verificado com `npm test`, `npm run build` e PostgreSQL 17 descartável.

- **P-013** · aberta em 2026-10-27 · resolvida em 2026-10-27 · Revisão do registro de visitas: a rota de coleta aceitava o
  teto global de corpo (upload) e cada chamada faz 6–7 escritas; faltava documentar o efeito de várias instâncias nos
  visitantes únicos e o `utmCampaign` livre → `POST /api/analytics/collect` tem teto próprio de 2 KB (413) no
  `server.js`, na função do Netlify e na própria rota, sem afetar o upload; `docs/VISITANTES.md` explica o sal/conjunto/limitador
  por instância (únicos inflados no Netlify, não na VPS) e o limite do `utmCampaign`. Teste novo em `tests/server/analytics.test.js`;
  `npm test` e `npm run build` verdes.

- **P-011** · aberta em 2026-10-27 · resolvida em 2026-10-27 · O site não registrava visitas nem entregava o relatório
  que o Panel Desktop espera (atende à P-074 do painel) → o servidor conta cada página aberta de forma agregada (país,
  cidade, origem, campanha, aparelho, página; sem IP, sem cookie) na tabela `site_visit_stats` e responde
  `GET /api/analytics/report?days=N` com `X-Analytics-Key` = `ANALYTICS_READ_KEY`, no formato do painel (`window`,
  `totals`, `daily`, `rankings`). `/privacidade` atualizada. Verificado com testes automáticos (`tests/server/analytics.test.js`),
  `npm run build` e requisições reais ao servidor local, com SQLite e com PostgreSQL 17 (ver `docs/VISITANTES.md`). Falta só ligar no painel:
  `ANALYTICS_READ_KEY` no site e `SiteAnalytics__BaseUrl`/`SiteAnalytics__ReadKey` na API (Hostinger).

- **P-010** · aberta em 2026-10-21 · resolvida em 2026-10-21 · Achados baixos da varredura no site → `RouteSeo`
  atualiza `canonical` e `og:url` na navegação interna e o caminho não diferencia maiúsculas (`/Comprar` mostra o
  título de `/comprar`); `server/http/origins.js` tira a barra final de `ALLOWED_ORIGINS` no `server.js` e na função
  do Netlify; o limite por processo do `rateLimit.js` ficou documentado em `SEGURANCA.md` (com um processo só na VPS
  basta). Teste `tests/seo-rota.test.js`; suíte 195 de 195 e build.
- **P-005** · aberta em 2026-10-19 · resolvida em 2026-10-21 · Formulário de orçamento nunca provado de ponta a ponta →
  provado com o servidor do site local e a API local: o formulário da home enviou o pedido, o site respondeu `201`, o
  pedido ficou no banco central (`solicitacoes_orcamento`, id 11, origem `Site`) e apareceu na tela Orçamentos do painel
  real (roteiro `--real` da `.visual-validation` do painel, que achou "#11 Teste P-005 Site (Site)" na lista).
- **P-002** · aberta em 2026-10-19 · resolvida em 2026-10-21 · A fonte Inter nunca carregava → o dono autorizou baixar a
  Inter (OFL); entrou pelo pacote `@fontsource-variable/inter` 5.3.0 (versão exata), importado em `src/main.jsx`, e o
  `--font-sans` passou a começar por `"Inter Variable"`. O build gera os `.woff2` em `dist/assets`, servidos pelo próprio
  site como `font/woff2`, então o CSP `font-src 'self'` não precisou mudar. Conferido no navegador com o servidor local:
  `document.fonts` mostra "Inter Variable 100 900" carregada e o `body` usa a Inter.
- **P-008** · aberta em 2026-10-19 · resolvida em 2026-10-21 · Mesmo título em todas as páginas → título e descrição por
  rota em `shared/seo.js` (aprovado pelo dono), aplicados no navegador por `src/app/RouteSeo.jsx` e no HTML enviado pelo
  `server.js`; conta, painel e 404 com `noindex`; o `index.html` passou a vender o Oliver Inventory. Conferido: 5 testes
  em `tests/seo.test.js`, `curl` de `/comprar` devolve o título e o canonical da rota, e no navegador a navegação interna
  de `/termos` para `/comprar` troca título, descrição e canonical. Suíte do site: 162 de 162.
- **P-004** · aberta em 2026-10-19 · resolvida em 2026-10-20 · README e `scripts/dev-api.mjs` desatualizados → README
  com as rotas da loja, o produto como conteúdo principal, o portfólio vindo do admin e o aviso do destino na VPS; a nota
  de que a integração "não está no GitHub" saiu; o script não fala mais da Netlify Function.
- **P-003** · aberta em 2026-10-19 · resolvida em 2026-10-20 · A home ignorava os projetos do admin → a seção
  `Projects` lê `GET /api/projects` e usa `src/data/projects.js` só como reserva (carregando, API fora ou nenhum projeto
  público). Conversão em `src/utils/publicProjects.js` com 3 testes. Conferido no navegador: sem projeto público aparecem
  os 3 do arquivo; com um projeto público criado no banco de desenvolvimento, ele vira o destaque.
- **P-006** · aberta em 2026-10-19 · resolvida em 2026-10-19 · Termos e privacidade sem revisão jurídica e sem dados
  da empresa → o dono decidiu não usar advogado por enquanto e aprovou os textos. A razão social vem de `LEGAL_NAME`
  em `src/data/company.js` (hoje igual ao nome da empresa, até o dono informar a razão social); CNPJ e endereço
  ainda não existem e entram no mesmo arquivo quando existirem. Comentários de "revisão pendente" removidos.
- **P-007** · aberta em 2026-10-19 · resolvida em 2026-10-19 · O site citava MySQL → mockup da home, tecnologias,
  projeto em destaque e dica do admin passaram a dizer PostgreSQL (`grep MySQL src` vazio; build ok).
- **P-009** · aberta em 2026-10-19 · resolvida em 2026-10-19 · Faltava a área do cliente comprador → página
  `/minha-licenca` com link de acesso por e-mail (30 min) e resumo da licença, rotas `/api/account/*` no site e
  `/api/v1/site/account/*` na API. Testes: 7 no site, 15 na API (token adulterado, vencido, de outra chave). Conferida
  no navegador com API falsa. A prova com API, banco e e-mail reais fica no P-016 do painel.
