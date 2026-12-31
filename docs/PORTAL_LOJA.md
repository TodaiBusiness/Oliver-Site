# Portal de pedidos da loja (site)

Lado SITE do portal `/l/:slug` (contrato PDV, API e site: Parte 3). A API da loja guarda catálogo, pedidos, aprovação e fiado; o site guarda só **identidade e senha** dos clientes da loja e faz de BFF.

## Visão geral

- SPA: `src/pages/portal/*`, carregada à parte (`PortalApp`, lazy) dentro de `PortalLayout`, FORA do `SiteLayout`. Rotas: `/l/:slug`, `entrar`, `cadastro`, `esqueci-senha`, `redefinir-senha`, `catalogo`, `carrinho`, `pedidos`, `pedidos/:id`, `fiado`, `conta`.
- BFF: `/api/portal/:slug/...` (`server/services/portal.js`, rotas em `server/app.js`).
- Cliente HTTP da API: `server/services/portalApi.js` (itens 9 a 16 do contrato). Usa `LICENSING_API_BASE_URL` + `SITE_SERVICE_API_KEY` (mesmo par do checkout), `fetch` injetável, tempo máximo e erros genéricos.
- Visitas: a rota da vitrine soma quantos aparelhos abriram cada loja por dia, sem cookie e sem guardar IP; a API lê em `GET /api/service/portal/visitas` (ver `VISITANTES.md`).
- Callback API -> site: `POST /api/service/portal/eventos` (só com `X-Service-Key`), envia e-mail ao dono da conta (tipos `pedido`, `conta` e `agendamento`).

## BFF

| Método e rota | Auth | Nota |
|---|---|---|
| GET `/vitrine` | pública | nome, cores, avisos, horários, `fiadoAtivo`; nunca preço |
| GET `/logo`, `/produtos/:id/imagem` | pública | bytes só se forem imagem de verdade (PNG/JPEG/GIF/WebP até 200 KB); `nosniff`; imagens servidas pelo site por causa da CSP. A logo leva `ETag` (hash do conteúdo) e `Cache-Control: public, max-age=300`; `If-None-Match` igual dá 304 |
| GET `/vitrine` | pública | nome, cores, avisos, horários, `abertoAgora`, `proximaAbertura`, `prazoCancelarMin`, `fiadoAtivo`; nunca preço (`emailContato` fica no servidor) |
| GET `/logo`, `/produtos/:id/imagem` | pública | bytes só se forem imagem de verdade (PNG/JPEG/GIF/WebP até 200 KB); `nosniff`; imagens servidas pelo site por causa da CSP |
| POST `/register` | pública | sempre 202 (e-mail repetido é indistinguível; a pessoa recebe aviso por e-mail) |
| POST `/login` `/logout` `/forgot` `/reset` | pública/sessão | erro único "E-mail ou senha incorretos."; `forgot` sempre 202 |
| GET `/me` | sessão | dados da conta + `{estado,tabela}` vindos da API |
| GET `/catalogo` | sessão | UM preço (`preco` = `precoAplicado`); lista branca de campos |
| POST/GET `/pedidos`, GET `/pedidos/:id`, POST `/pedidos/:id/cancelar` | sessão | `contaId` SEMPRE o da sessão |
| GET `/fiado` | sessão | 404 se a loja não usa fiado |

## Portal v2 (contrato-portal-v2, seções 2 a 6)

Tudo aditivo: sem os campos novos na vitrine, o site se comporta como antes.

| Método e rota | Auth | Nota |
|---|---|---|
| GET `/vitrine` | pública | + `entregaModo` (`fixa`/`km`), `entregaKm {base, porKm, maxKm}` (nunca as coordenadas da loja), `aceitaSemCadastro`, `formasPagamento` (só `pix`, `cartao`, `dinheiro`; ausente = `null`, sem escolha na tela) |
| POST `/frete` `{endereco}` | pública (escrita: `X-Portal-Request` e teto de escrita por IP) | repassa `POST /api/v1/site/portal/{slug}/frete`; endereço em objeto vira a mesma linha do pedido. `address_not_found` → 400 `ADDRESS_NOT_FOUND` com texto próprio |
| GET `/cardapio` | pública | só loja com `aceitaSemCadastro`: catálogo de varejo pedido à API **sem `contaId`**. Se a API não responder assim, 404 `CARDAPIO_FECHADO` e a tela pede nome e WhatsApp (ou login) antes dos preços. **Depende da API** (fora do contrato v2) |
| POST `/convidado` `{nome, telefone, endereco?, acceptPrivacy, remember?}` | pública | conta de convidado: aqui com e-mail interno `<id>@convidado.invalid` e senha impossível; na API `POST /contas` com `convidado: true` e `contaId` `g-<uuid>`. Abre a sessão (lembrada por padrão). Loja sem convidado: 403 `GUEST_NOT_ALLOWED` |
| POST `/conta/senha` `{email, password}` | sessão de convidado | convidado vira conta com senha (mesmo `contaId`). E-mail já usado na loja: 409 `EMAIL_EM_USO`. Na API a conta continua `convidado` (o contrato não tem rota para promover) |
| POST `/enderecos` `{enderecos:[...]}` | sessão | troca a lista de endereços salvos (até 6, com `apelido` opcional). O endereço de cada pedido com entrega entra sozinho no topo da lista |
| POST `/pedidos` | sessão | + `formaPagamento` (`pix`/`cartao`/`dinheiro`; ignorada no fiado) e `trocoPara` (só com dinheiro; a API confere ≥ total). A taxa é sempre a da API; o detalhe traz `formaPagamento`, `trocoPara`, `entrega.distanciaKm` |
| POST `/cupom` `{codigo, subtotal}` | pública (escrita; teto próprio de 40 em 10 min por loja e IP) | prévia do desconto: `{codigo, desconto, motivo}`. Só aparece na tela quando a vitrine traz `aceitaCupom`. No POST `/pedidos` vai `cupom`; a API confere tudo de novo e, se não valer mais, 409 com o motivo e o pedido não é feito. O detalhe traz `cupom` e `desconto`. O código digitado fica no `sessionStorage`, por loja |
| POST `/login` | pública | + `remember`: `true` = sessão de 60 dias renovada a cada uso (cookie reenviado com o prazo novo, no máximo 1x/min); `false` = cookie sem `Max-Age` (some ao fechar o navegador); ausente = como antes |

- Sessão lembrada (`portal_sessions.remember = 1`) não cai pelos 7 dias de inatividade; só pelo prazo, que cada uso renova. A faxina também respeita isso.
- Convidado não recebe e-mail de evento de PEDIDO (o aviso é pelo WhatsApp, no PDV; no agendamento ele pode informar um e-mail) e não pode pedir link de senha nem entrar pelo login.
- Banco: colunas novas `portal_accounts.addresses` (lista JSON) e `portal_sessions.remember` (migração automática nos dois bancos).
- Teste: `tests/server/portal-v2.test.js`. API falsa: loja `pizzaria-demo` em `scripts/mock-portal-api.mjs`.

## Busca, favoritos e venda por peso

Só na tela: nenhum campo ou rota nova de pedido.

- **Busca** (`buscarProdutos` em `format.js`): campo no alto do cardápio com 8 produtos ou mais. Sem acento, em qualquer ordem, e quem tem as palavras no nome vem primeiro. A lupa na barra de categorias só aparece quando o campo saiu da tela.
- **Favoritos** (`favoritos.js`): só os ids, por loja, no `localStorage` deste aparelho (até 60). Não vão para a conta nem para a loja; produto que saiu do cardápio some da lista.
- **Venda por peso** (`vendidoPorPeso`, unidade `kg`): pesos de um toque, "quanto quer gastar" (`pesoPorValor` nunca passa do valor pedido e respeita o `multiplo` que a API valida) e o aviso de valor estimado. O pedido por valor segue na observação do item, "Quero R$ 30,00 deste item.", para a loja ver ao separar. O ajuste do total pelo peso real ainda é feito pela loja, fora do portal.
- **Serviços**: `/agenda` passou a entregar `descricao` (até 500), e a lista é separada por categoria quando há mais de uma.
- Testes: `tests/portal-peso-busca.test.js`.

## Capa, banners e nomes das áreas

A vitrine traz `pagina` (ou `null`, em API antiga ou loja que não configurou): `{nomePedidos,nomeAgenda,capa,banners:[{imagem,texto,categoria}],equipe:[{profissionalId,foto}]}`. `equipe` são as fotos de quem atende, no passo "Com quem?"; sem foto, ficam as iniciais. O lojista edita no PDV.

- **Imagens**: GET `/api/portal/:slug/pagina/:hash`, pública, com as mesmas conferências da foto do produto. O caminho da API não vai ao navegador: só o hash sai dela.
- **Capa** (3:1) no alto da página e **banners** (2:1) antes dos produtos, escondidos durante a busca. Imagem que não abre some, sem deixar buraco.
- Banner com `categoria` que existe na página rola até ela; sem categoria, ou com uma que saiu do catálogo, é só imagem.
- **Nomes**: trocam "Cardápio" e "Agendar" no menu. As frases da página falam em "produtos", para servir a qualquer nome.

## Loja aberta ou fechada

A API calcula (`abertoAgora` booleano; `proximaAbertura` `yyyy-MM-ddTHH:mm` em hora de Brasília ou `null`); o site só mostra. Lista branca no BFF: `abertoAgora` que não for booleano vira `null` (sem selo) e `proximaAbertura` fora do formato vira `null`.

- Selo no cabeçalho (`StoreStatus`, `statusDaLoja` em `format.js`): **Aberto agora** (verde-escuro com ícone de check, texto branco 7,1:1, independente das cores da loja) ou **Fechado agora · abre amanhã às 08:00** (neutro, ícone de relógio, cores do tema; nunca em tom de erro). "Hoje / amanhã / dia da semana / dd/MM" comparam com o dia de hoje em Brasília (`aberturaEmTexto`). Sem `proximaAbertura`, só "Fechado agora".
- Carrinho: com a loja aberta a pedidos e fechada agora, aviso "A loja está fechada agora; seu pedido fica na fila e a loja confirma quando abrir." O site **não bloqueia** o envio. Atenção: a API de hoje ainda recusa pedido fora do horário (409 `store_closed`, "A loja não está aceitando pedidos agora."); o aviso só é verdadeiro quando a API deixar de recusar.
- Cancelar (`podeCancelarPedido`): `prazoCancelarMin` 0 esconde o botão (com texto "Esta loja não permite cancelar pelo portal"); fora isso vale `podeCancelar` da API, `cancelavelAte` ou a conta do prazo, e só em `recebido`.
- O selo reflete o momento do carregamento da página, não é atualizado sozinho.

## Segurança

- **Isolamento**: tabelas `portal_accounts`, `portal_sessions`, `portal_resets` (todas com `store_slug`; e-mail único por loja). Nunca usa `users`/`oi_session`: conta do portal não entra em `/cliente` nem `/admin` e vice-versa.
- **Sessão**: cookie `oi_portal_<slug>`, HttpOnly, SameSite=Lax, `Path=/api/portal/<slug>`, Secure em produção. No banco fica o SHA-256 do token; a consulta confere o `store_slug` da sessão E da conta. Limite absoluto de 30 dias e 7 dias de inatividade (`PORTAL` em `server/config.js`). A faxina apaga as vencidas.
- **Senha**: scrypt (`security/password.js`) e a mesma regra de força do site. Login de e-mail inexistente gasta o mesmo scrypt.
- **Limites** (em memória, por instância): login por IP (20/10 min) e por loja+e-mail+IP (5/15 min); cadastro (5/10 min e 15/h por IP); recuperação (5/10 min por IP, 3/h por e-mail); redefinição (10/10 min); leitura (600/min); pedidos (20/h por conta).
- **CSRF**: escrita exige `X-Portal-Request: 1` (navegador de outro site não consegue enviar sem CORS, que não existe), recusa `Sec-Fetch-Site: cross-site` e, com origens configuradas, a conferência de `Origin` já existente.
- **Preço**: sem sessão não há catálogo; a vitrine não leva valor. Qualquer outro preço que a API mande é descartado. O servidor nunca confia em preço/total do navegador (a API recalcula).
- **Recuperação de senha**: token de 32 bytes, SHA-256 no banco, 30 min, uso único, preso à loja, no fragmento da URL (`#token=`); redefinir derruba as sessões.
- **LGPD**: aceite no cadastro (`consent_at`), política de privacidade atualizada, cookie de sessão como armazenamento essencial. `/l/*` não entra na contagem de visitas.
- **Logo**: só `data:image/...` ou caminho da própria API (nunca URL externa: SSRF). A logo que o lojista escolhe no PDV chega assim: a API põe `logoUrl: /api/v1/site/portal/{slug}/logo` na vitrine, o BFF busca esse caminho com a chave de serviço, confere os bytes (`detectarTipoReal`: SVG, HTML e arquivo acima de 200 KB viram 404) e a serve em `/api/portal/:slug/logo`; a vitrine do site sempre aponta para o caminho do BFF. Teste: `tests/server/portal.test.js` (logo enviada pelo PDV).

## E-mails

`mailer.send` aceita `html`, `fromName` (nome da loja, endereço continua o de `MAIL_FROM`) e `replyTo`. Textos em `services/portalMail.js` (tudo que vem de fora é escapado). O callback repete-seguro: mesmo evento em 10 min não duplica e provedor fora responde 503 para a API tentar de novo. Reply-to sai se a vitrine trouxer `emailContato` (ou `email`).

## Tema da loja

`shared/portalTheme.js` transforma `cores{primaria,secundaria,fundo}` em propriedades `--p-*` no `<html>` (via CSSOM, compatível com a CSP). Todo par de texto passa 4,5:1 (3:1 para borda de campo e foco); cor inválida ou fundo de tom médio cai para a cor segura. Teste: `tests/portal-theme.test.js`.

## Verificado contra a API real (18/11/2026)

Fluxo ponta a ponta com a API real e um PDV simulado: cadastro, aprovação como atacado (preço muda), pedido, aceite, recusa, cancelamento, fiado, e-mail por callback e isolamento entre duas lojas. Corrigido: `entrega.endereco` do pedido vai à API como UMA linha de texto (a API recusa objeto com 400); o detalhe do pedido mostra o endereço em texto.

## Suposições sobre a API (confirmar com a parte da API)

- Vitrine traz `abertoAgora`, `proximaAbertura`, `prazoCancelarMin` (confirmados na API); `emailContato` ainda não existe lá (o site já o aceita se vier); `horarios` é texto, lista ou mapa (com `faixas` opcional).
- Catálogo: `{produtos:[{produtoId,nome,categoria,unidade,descricao,precoAplicado,disponivel,multiplo,caixaQtd,imagemHash}]}`; a foto só é pedida se houver `imagemHash` (ou `temImagem:true`).
- **Leve também** (31/12/2026): `relacionados:[produtoId,...]` (banco 69 da API) traz o que mais sai na mesma venda, contado pelo PDV. `src/pages/portal/relacionados.js`
  escolhe até 3 para a janela do produto e para o carrinho: fora do catálogo, esgotado ou já no carrinho não entra, e a grade vai inteira. Produto com escolhas abre por cima da
  janela, sem perder o que já foi marcado; no carrinho entram só os de um toque. Sem o campo (PDV ou API antigos, loja sem vendas) nada aparece.
- **Venda por quilo** (31/12/2026, banco 70 da API): `preparos:["Bife fino",...]` vira botões na janela do item por quilo, e o escolhido vai no começo da observação
  ("Preparo: Bife fino."). Depois que a loja pesa, o pedido traz `pesoReal` e `valorReal` no item e `totalPesado`: o acompanhamento troca "Total estimado" por "Total depois de
  pesar", e avisa para falar com a loja se passou mais de 10% (e mais de R$ 1) do estimado. Sem os campos fica como antes. No mock, `POST /__mock/pedidos/{id}/pesagem` faz o papel do PDV.
- **Variações** (30/12/2026): o produto de grade traz `variacao:{grupoId,grupo,valores:[{atributo,valor,ordem}]}` (banco 66 da API). `src/pages/portal/variacoes.js`
  junta as combinações num item ("3 cores, 4 tamanhos", "a partir de" quando o preço muda) e a janela pede cada atributo antes de liberar o botão; esgotado fica
  riscado e tocável. Carrinho e pedido usam o `produtoId` da combinação. "Pedir de novo", favoritos e mais pedidos mostram a combinação exata, e a busca que acha
  uma só já abre com ela marcada. A foto é a da combinação, a de outra da mesma cor ou a única da grade, nunca a de outra cor. Mock: loja `moda-demo`.
  No atributo de cor ou tom, `cores.js` põe a amostra ao lado do nome ("Verde musgo"); se o nome não diz a cor ("Tom 02"), usa a foto daquela opção.
- **Produto que o cliente monta e fotos extras** (30/12/2026, banco 67 da API): o produto montável traz `montagem:{grupos:[...]}` (etapas com mínimo, máximo, grátis,
  preço extra e opções; `precoPor` = preço da opção conforme o tamanho) e até 4 `fotos` (hashes, servidos em `/api/portal/:slug/produtos/:id/fotos/:hash`). A conta da tela
  fica em `src/pages/portal/montagem.js` e repete a regra da API (`PortalMontagens.Choose`), que confere e cobra de novo ao receber o pedido: mudou uma, muda a outra.
  Montagem que chega torta deixa o produto esgotado, nunca vendido como simples. No carrinho cada montagem é uma linha própria (`k`), com "Mudar escolhas"; se a loja mudar
  as opções, a linha pede para escolher de novo. A observação do montável vai no item (`observacao`); a dos outros segue na do pedido. A janela (`MontagemSheet.jsx`)
  e a do produto comum usam a mesma moldura e galeria (`folha.jsx`). Mock: loja `acai-demo`.
- **Sob encomenda** (06/12/2026, confirmado na API do Panel-Desktop): com a opção do PDV "Atacado e revenda pedem mesmo sem estoque", a API manda o
  produto zerado com `disponivel:true` e `sobEncomenda:true`, só para contas de atacado e revenda (o varejo continua vendo "Esgotado", ou nem vê, com
  "Some do site"). O BFF repassa `sobEncomenda` só quando é `true`; o cardápio mostra "Sob encomenda" nas notas do item (cor da loja, como o "no carrinho"), a janela do
  produto avisa "Está sem estoque agora, mas você pode pedir" e o carrinho escreve "· Sob encomenda" ao lado do preço. O pedido segue normal; a loja
  aceita no PDV e o estoque fica negativo. Mock: `lojas['loja-demo'].revendaSemEstoque = true`. Teste: `tests/server/portal.test.js` ("pedem mesmo
  sem estoque"). Fotos: `docs/evidencias/portal-sob-encomenda-item-390.png` e `portal-sob-encomenda-janela-390.png`.
- Pedido: `podeCancelar`/`cancelavelAte` opcionais; `itens[].precoUnitario`, `entrega.taxa`.
- Erros: ProblemDetails com `code`; `portal_inactive` (404) e `addon_not_active` (403) viram "loja indisponível". Códigos de recusa conhecidos têm texto próprio (`min_order`, `item_unavailable`, `invalid_multiple`, `outside_hours`, `cancel_window_closed`...); os demais 400/409/422 repassam `detail` só se for curto.

## Verificado com a logo do PDV (18/11/2026)

API real (PostgreSQL) + site real + `scripts/simular-pdv-logo.mjs`, que faz o que o PDV faz (ativa um computador, liga o adicional, configura o portal, publica o catálogo e envia a logo com `PUT /pdv/portal/logo`; `--remover` chama o `DELETE`). A vitrine `/l/loja-logo` mostra a logo no cabeçalho (fotos em `docs/evidencias/portal-logo-390.png` e `portal-logo-1280.png`); depois do `DELETE` a vitrine volta sem `logoUrl` e `/api/portal/:slug/logo` dá 404. Variáveis do script: ver o cabeçalho dele.

## Agendamento (Parte 5, lado do site)

Contrato: `CONTRATO_AGENDA_PORTAL.md`. O PDV publica regras e ocupação; a API calcula horários livres e SEGURA o horário (`solicitado`) até a loja confirmar. O site só autentica, valida e repassa.

- **Aba "Agendar"**: só aparece com `temAgenda: true` na vitrine (B1/vitrine). Loja que tem agenda e não recebe pedidos (`aceitaPedidos` falso) vira "só agenda": o menu esconde Catálogo/Carrinho/Pedidos, e a entrada mostra "Agendar horário". `/agenda` 404 vira `AGENDA_INATIVA` ("Esta loja não recebe agendamentos pelo portal").
- **Cliente HTTP** (`portalApi.js`): `agenda`, `horarios`, `vagas`, `criarAgendamento`, `agendamentos`, `agendamento`, `cancelarAgendamento`, `remarcarAgendamento` (B1 a B4), todos com lista branca. Serviços chegam só com `id, nome, categoria, duracao, preco, exigePorte, porte{P,M,G:{duracao,preco}}` (o preço da loja, nunca custo, comissão ou outra tabela); profissionais só com `id, nome, cor, servicos[ids]` (jornada, folgas e ocupação ficam na API). Recusas de escrita e de horários (`slot_taken`, `too_soon`, `too_far`, `cancel_window_closed`, `porte_required`...) têm texto próprio em PT-BR; outros erros viram "portal indisponível".
- **BFF** (`/agenda`, `/agenda/horarios` e `/agenda/vagas` são públicas, com teto por IP; o resto exige sessão, da conta ou de convidado; `contaId` SEMPRE o da sessão, `?contaId=` ou `contaId` no corpo do navegador são ignorados):

| Método e rota | Nota |
|---|---|
| GET `/agenda` | preset, rótulos, serviços ativos, profissionais, regras |
| GET `/agenda/horarios?servicos=a,b&profissionalId=id\|qualquer&data=YYYY-MM-DD[&porte=P\|M\|G]` | valida tudo antes de chamar a API; só esses 4 parâmetros passam |
| GET `/agenda/vagas?servicos=a,b&profissionalId=id\|qualquer&de=YYYY-MM-DD&dias=1..14[&porte=P\|M\|G]` | `{dias:[{data, vagas}], primeiro}`: quantos horários cada dia tem e o primeiro livre (mesmo objeto de `slots`). Mesma validação; guardada por 30 s, e esquecida quando alguém marca, remarca, cancela ou perde o horário. É um extra da tela: API antiga (404) ou falha só esconde as contagens |
| POST `/agendamentos` | `servicos[]` (1 a 10 ids), `profissionalId\|null`, `inicio`, `pet{nome,especie,raca,porte}`, `porte`, `observacao` (500), `idempotencyKey`, `emailContato` (opcional, só de convidado); escrita exige `X-Portal-Request`; 20/h por conta |
| GET `/agendamentos`, GET `/agendamentos/:id` | só da conta; id de outra conta/loja dá 404 |
| POST `/agendamentos/:id/cancelar`, `/remarcar {novoInicio, profissionalId?}` | a API confere o prazo (`prazoCancelarMin`) e o horário novo; remarcar volta a `solicitado` |

- **Sem cadastro**: vale para a loja com `aceitaSemCadastro` (a mesma opção do PDV que libera pedido sem cadastro). Contra horário falso: até 3 horários em aberto por WhatsApp e loja (409 `GUEST_BOOKING_LIMIT`), 10 agendamentos por hora por IP em cada loja. O mesmo envio repetido (`idempotencyKey`) não conta de novo nem avisa de novo. Como o e-mail não é verificado, cada destinatário recebe no máximo 8 avisos de pedido ou confirmação por dia, somando criar e remarcar; o que a loja decide (recusa, cancelamento, troca de horário) sai sempre. A leitura pública da agenda tem teto de 60/min por IP em cada loja e cache de 15 s. Loja sem a opção mostra serviços, preços e horários, e pede a conta só no último passo (as escolhas ficam em `sessionStorage` por 30 min).

- **SPA**: `/l/:slug/agendar` (3 passos em `?passo=`: Serviço; Horário, com "Com quem?" e porte; Seus dados, com pet, contato e recado; total e botão fixos embaixo), `/l/:slug/agendamentos` e `/agendamentos/:id` (status, cancelar, remarcar, pôr no calendário e, se a vitrine trouxer `whatsapp`, falar com a loja). Cada dia da faixa mostra quantas vagas tem, e o primeiro horário livre vem num botão acima dela (na tela de remarcar, só as vagas). Horários em botões por período (manhã, tarde, noite), em hora de Brasília. Serviço com porte pede o porte ANTES dos horários (a duração muda com ele); preset Pet shop sem serviço por porte pede o porte no passo do pet. Horário ocupado (409 `SLOT_TAKEN`) volta ao passo dos horários, recarrega a lista e avisa. Fora do horário da loja: "a loja confirma quando abrir". Sem pagamento online. Rótulos: Barbearia = Barbeiro, Pet shop = Tosador, demais = Profissional (o que a loja publicar em `rotulos.profissional` vence). Cancelar e remarcar aparecem só enquanto `podeCancelar` (se a API mandar) ou o prazo da loja permitir.
- **E-mail (B5)**: callback `tipo: 'agendamento'` com `{slug, agendamentoId, contaId, estado, motivo?, inicio}`. Manda e-mail em `solicitado`, `confirmado`, `recusado`, `cancelado_cliente`, `cancelado_loja` e `remarcado` (`concluido` e `nao_compareceu` respondem `sent:false, reason:'sem_aviso'`). Texto com nome da loja, serviço, profissional (do detalhe, se a API responder) e horário "em horário de Brasília"; HTML escapado. Não repete o mesmo estado + horário em 10 min (remarcar para outro horário avisa de novo).
- **Horário marcado pela própria loja** (balcão ou celular): callback `tipo: 'agenda_loja'` com `aviso {agendamentoId, estado, inicio, outros?, nome?, email, servicos, profissional?}`; `estado` é `marcado`, `remarcado`, `cancelado` ou `lembrete`. Não há conta nem agendamento no portal: o e-mail sai sem link, com o nome da loja, e nada é gravado. Uma série vira um e-mail só, com todas as datas. Teto de 60 por loja e 8 por destinatário a cada 24 h (o plano grátis do provedor manda 100 por dia, somando as lojas). `lembrete` é o da véspera: quem decide a hora é o PDV, o site só monta e envia.
- **Avisos do site**: a API só avisa o que a LOJA faz, então o site manda sozinho o e-mail de pedido recebido (ou confirmado, na confirmação automática; o aviso repetido da API é ignorado). Conta usa o e-mail dela; convidado, o `emailContato` guardado em `portal_bookings` (apagado na faxina, um dia depois do horário).
- **Lembrete da véspera**: a cada 10 min o servidor manda o e-mail dos horários que começam em 24 h (`shared/agendaLembrete.js`), só `confirmado` ou `remarcado` pela loja, relendo o agendamento na API antes. Marcado com menos de 27 h não tem lembrete. Falha tenta de novo a cada 30 min até a hora do atendimento. Só cobre o que foi marcado pelo site e precisa de `RESEND_API_KEY` e `MAIL_FROM`.
- **Suposições** (confirmar com a API): vitrine traz `temAgenda`; `rotulos` é um mapa com `profissional`/`profissionais`/`qualquer`/`agendar` (todos opcionais); horários vêm como ISO com ou sem fuso (sem fuso = Brasília); `motivoVazio`: `antecedencia_minima`, `antecedencia_maxima`, `profissional_nao_atende`, `sem_horarios` (dia fechado ou lotado; qualquer outro cai neste); a vitrine pode trazer `whatsapp` (a API ainda não manda); detalhe do agendamento pode trazer `podeCancelar`.
- **Testes**: `tests/server/portal-agenda.test.js` (BFF, isolamento por conta e por loja, validação, cliente HTTP com `fetch` falso, e-mail) e `tests/portal-agenda-format.test.js` (hora de Brasília, rótulos, prazo), `tests/server/portal-agenda-avisos.test.js` (sem cadastro, limites, e-mails, lembrete) e `tests/portal-agenda-depois.test.js` (calendário, WhatsApp, rascunho, dia vazio). Capturas: `docs/evidencias/agenda-*-390.png` e `-1280.png` (fluxo completo no mock: horários, revisar, detalhe, lista, remarcar, conflito 409, porte do pet).

## Testar sem a API real

`node scripts/mock-portal-api.mjs` sobe a API falsa (porta 8799, lojas `loja-demo`, `moda-demo` (cor e tamanho), `acai-demo` (produto montável e fotos extras), `so-retirada`, `cor-ruim`, `loja-fechada` (fechada agora, abre amanhã às 08:00, prazo de cancelar 0), `barbearia-demo` (agenda preset Barbearia, só agenda, aceita sem cadastro), `petshop-demo` (agenda preset Pet shop, serviços por porte, fechada agora, pede conta), `loja-inativa`). Site local:

```
LICENSING_API_BASE_URL=http://localhost:8799 \
SITE_SERVICE_API_KEY=chave-do-mock-do-portal-0123456789abcdef npm run dev:api
```

Os testes (`tests/server/portal.test.js`) usam o mesmo mock por `fetch` falso. Controles de bancada: `POST /__mock/pedidos/:id/estado`, `POST /__mock/contas/:id/decisao`, `POST /__mock/agendamentos/:id/estado {estado,motivo}` (a loja confirma, recusa, conclui) e `POST /__mock/agenda/ocupacao {slug,profissionalId,inicio,fim}` (o PDV ocupa um horário). O mock calcula horários com jornada, folga, antecedência e conflito (B1 a B4).

## Banco

`npm run db:migrate` cria as quatro tabelas (`portal_accounts`, `portal_sessions`, `portal_resets`, `portal_bookings`; SQLite e Postgres; `schema.*.sql` e `reset.*.sql`).

## Integração real da Parte 5 (API + site + PDV rodando juntos)

Fluxo conferido com a API real (PostgreSQL, esquema 23), este site e um console que usa as classes reais do PDV (`PublicacaoAgendaMontador`, `PortalAgendaRegras`, `PortalCliente`,
`AgendaDisponibilidade`): vitrine com `temAgenda` e rótulos por preset; horários livres iguais aos do PDV em 15 cenários (jornada com pausa, folga, ocupação do PDV, porte, serviços
encadeados, "qualquer profissional"); pedido que segura o horário e 409 `slot_taken` com recarga da lista; confirmar, recusar e remarcar pela loja (e-mail do tipo agendamento);
cancelar e remarcar pelo cliente dentro e fora do prazo; confirmação automática; loja "fechada" aceitando pedido; isolamento entre lojas; agenda retirada (`DELETE`) = 404 `portal_agenda_inactive`.
Divergências corrigidas neste repositório: o BFF lia a agenda no formato do contrato antigo (`duracao`, `porte{}`, `slotMin`, minutos) e agora lê a da API (`duracaoMin`, `portes[]`,
`passoMin`, `antecedenciaMinHoras`, `servicoId`, `confirmacaoAutomatica`), completando o porte sem valor próprio com o valor-base; o horário escolhido leva `duracaoMin` e `total` da API (exceção
do profissional) para o resumo; `remarcado` também pode ser cancelado e remarcado pelo cliente. Capturas: `docs/evidencias/integracao-agenda-*`.
Limite conhecido: ao remarcar, os horários do próprio agendamento aparecem ocupados na lista (a API aceita remarcar sobre si mesmo, mas B2 não exclui o pedido).
