# Assinatura pelo site (Asaas): cartão, Pix, anual e teste grátis

Rotas do site: `/assinar` e `/trocar-cartao/<código>`. Endpoints: `POST /api/subscribe`, `GET /api/subscribe/quote`, `GET /api/subscribe/pix/<compra>`, `POST /api/card-update/summary` e `POST /api/card-update`. O Asaas fica na API de licenças; o site só chama essa API com `X-Service-Key`.

## Fluxo

1. Empresa, computadores e adicionais (os que a API vende pelo site, com o preço dela).
2. Plano (mensal ou anual), forma de pagamento (cartão ou Pix) e dia do vencimento: 15, 20 ou 30 (`shared/billing.js`). A primeira mensalidade é cobrada na hora; o dia vale para os ciclos seguintes (`nextDueDate`: o primeiro dia escolhido depois de completar pelo menos 1 mês, decisão do dono de 23/12/2026; a API calcula igual). Em meses curtos cobra no último dia do mês.
3. Cartão e CEP/número do endereço de cobrança; no Pix, o que vai acontecer e o botão "Gerar o Pix".
4. Sucesso: forma de pagamento, valor cobrado hoje, próxima cobrança, links para `/baixar` e `/minha-licenca`. No Pix, antes disso, a tela do código (abaixo).

**Quem decide o que aparece é a cotação.** Mensal ou anual, Pix, adicionais e teste grátis só existem na tela se vierem em `options`, `addons` e
`trialDays`. API antiga (sem esses campos) ou tudo desligado: a tela é a de sempre, só cartão e mensal. Os textos e valores saem de
`src/components/subscribe/offer.js`, a partir da cotação; a única conta feita na tela é a prévia do anual enquanto a pessoa está no mensal
(mensalidade × `yearlyPaidMonths`). O resumo sempre diz quanto é cobrado hoje, quanto depois, em que data, e a instalação à parte.

- **Escolha que o servidor não vende mais:** a tela volta para o que existe e avisa.
- **Servidor fora depois de mostrar as opções:** o resumo troca os valores por "a confirmar", o botão final trava e aparece "Conferir de novo".
- **Agendamento com IA** precisa do **Pedidos pelo site**: marcar um leva o outro junto (`ADDON_REQUIRES` em `shared/subscription.js`, a mesma regra da API).
- **Teste já usado** (`TESTE_JA_USADO`): a tela explica, e a pessoa pode assinar pagando hoje (a cotação e a compra vão sem `trial`).
- **O teste é pedido, nunca presumido:** `trial=true` só vai quando a tela mostrou o teste grátis. Sem ele a API cobra a primeira hoje, então um site antigo ou em cache nunca abre um teste sem a pessoa saber.
- **Teste fora do ar no envio:** se o dono desligar o teste entre a tela e o clique, a API recusa (400 em `errors.trial`), o site responde `TESTE_INDISPONIVEL` e a tela oferece assinar pagando hoje.

## Pix

`src/components/subscribe/PixPayment.jsx` mostra valor, prazo com contagem, QR Code, copia e cola e o andamento. A situação é perguntada a cada
5 s (com falhas seguidas, até 30 s); com a aba escondida para, e confere na hora em que ela volta. Vencido: oferece um pedido novo com os dados
já preenchidos.

- A compra fica em `sessionStorage` (`todai-pix`: código, valor, prazo e datas; nenhum dado pessoal). **Recarregar volta ao mesmo Pix, sem
  mandar a compra de novo.** Some ao sair da página depois de paga ou vencida.
- A contagem usa `expiresInSeconds`, calculado no servidor: relógio errado no aparelho não muda o prazo.
- No Pix o site nunca repassa cartão, mesmo que venha no pedido.

## Troca do cartão

O cliente recebe `<site>/trocar-cartao/<código>` (WhatsApp, Panel ou Minha licença). O link vale alguns dias e serve para uma troca. Se houver
cobrança em aberto, a tela mostra o valor e o botão vira "Trocar e pagar R$ X".

O código vale como senha. Cuidados:

- A página o tira do endereço e do histórico assim que abre e o guarda só na aba (`todai-troca-cartao`), até a troca terminar. O navegador o
  manda ao servidor no corpo, nunca no endereço das chamadas.
- O HTML dessa rota sai com `Referrer-Policy: no-referrer`, `Cache-Control: no-store` e `noindex` (`pageHeaders`), e com canonical e Open Graph
  sem o código (`isSecretPath` em `shared/seo.js`).
- A medição de visitas ignora a rota no navegador e no servidor. O servidor do site não registra o endereço pedido; **o provedor de
  hospedagem ou proxy pode registrar** a primeira abertura, por isso o link vale pouco tempo e uma vez só.
- Sem resposta do servidor, a tela não diz que falhou: pede para conferir, porque a troca pode ter sido feita.

- Recusa (402): a tela mostra o motivo que a API escreveu, porque ele diz se o cartão novo chegou a ser salvo. Texto longo ou com algo parecido
  com número de cartão é trocado pelo nosso.
- `status: pending`: o cartão foi trocado e a cobrança vencida ainda está sendo confirmada. A tela diz isso e não pede o cartão de novo.

**Minha licença:** o botão "Trocar cartão" aparece quando o resumo traz `canUpdateCard: true`. O clique manda o acesso do resumo a
`POST /api/account/card-update-link`; o servidor pede o link à API, confere que o endereço é do próprio site (`ALLOWED_ORIGINS`) e está em
`/trocar-cartao/`, e devolve só o caminho. O código segue pela aba, sem passar pelo endereço. Acesso vencido (401) volta ao pedido de link; sem
cartão do Asaas (409), a tela explica e oferece o WhatsApp.

O quadro de pagamento (`src/utils/licensePayment.js`) usa `billingMethod`, `billingCycle`, `chargeAmount`, `nextBillingAt`, `trialUntil`,
`cardBrand` e `cardLast4` para dizer mensal, anual, Pix ou teste grátis. Sem `billingCycle` (API antiga), fica como antes.

| Rota do site | API | Limite por visitante | Respostas |
| --- | --- | --- | --- |
| `POST /api/card-update/summary` `{token}` | `GET api/v1/site/card-update/{token}` | 20 por minuto | 200 `{storeName, cardBrand, cardLast4, overdue, amount, expiresAt}`; 404 `LINK_INVALIDO` |
| `POST /api/card-update` `{token, card, holder}` | `POST api/v1/site/card-update/{token}` | 8 em 10 minutos | 200 `{cardBrand, cardLast4, charged, status}`; 400; 402 `CARTAO_RECUSADO`; 404 `LINK_INVALIDO`; 409 `TROCA_EM_ANDAMENTO` |
| `POST /api/account/card-update-link` `{token}` | `POST api/v1/site/account/card-update-link` | 5 em 10 minutos | 200 `{url: /trocar-cartao/<código>}`; 401; 409 `SEM_CARTAO` |
| `GET /api/subscribe/pix/{compra}` | `GET api/v1/site/subscription/pix/{compra}` | 40 por minuto | 200 `{status: awaiting_pix, paid ou expired}`; 404 |

Fora do ar: 503 (`TROCA_INDISPONIVEL` ou `ASSINATURA_INDISPONIVEL`).

O navegador valida (Luhn, validade, CVV, CEP), e `server/services/subscribe.js` valida tudo de novo, inclusive `billingDay`.

## Contrato com a API de licenças

`POST {LICENSING_API_BASE_URL}/api/v1/site/subscription`, header `X-Service-Key`, JSON:
`companyName, contactName, taxId (dígitos), email, phone, devices, billingDay, card{holderName, number, expiryMonth 'MM', expiryYear 'YYYY', ccv}, holder{postalCode, addressNumber}, remoteIp`.
Opcionais, só enviados quando fogem do padrão: `cycle: 'yearly'`, `method: 'pix'` (sem `card` nem `holder`), `addons: [tipo]` e `trial: true`.

- 200: `{status 'active'|'pending', cardBrand, cardLast4, billingDay, nextDueDate (próximo ciclo), amount, chargedToday?, firstChargeAmount?}`. O navegador recebe só isso, conferido (os dois últimos são opcionais e só passam no tipo certo). `pending` é só fallback.
- `cardBrand` pode vir nulo (a API nem sempre sabe a bandeira): a compra continua valendo.
- Também 200: `status 'trial'` (nada cobrado hoje, com `trialEndsOn`) e, no Pix, `status 'awaiting_pix'` com `pix{purchaseId, payload, qrCodeImage, expiresAt, amount}`. Pix sem código, prazo ou valor válido vira 503; imagem inválida sai e fica só o copia e cola.
- 400: `{errors:{campo:[msgs]}}` (repassado só para campos conhecidos; mensagem com número de cartão é descartada).
- 402: `CARTAO_RECUSADO`. 409: `TESTE_JA_USADO` quando a API manda esse `code`; nos outros casos, mensagem neutra (`CONFIRA_O_EMAIL`). 429 da API: 429 com a mesma mensagem do limite do site. Outros e timeout: 503 `ASSINATURA_INDISPONIVEL`.
- Limite: 8 pedidos válidos por 10 minutos por visitante (429). Pedido inválido não conta.

## Segurança

- Dados de cartão passam só em memória, a caminho da API. Não são gravados, não vão para log, auditoria nem analytics, e nunca voltam na resposta (nem em erro). Os testes em `tests/server/subscribe.test.js`, `subscribeChoice.test.js` e `cardUpdate.test.js` conferem isso.
- Corpo limitado a 8 KB nessa rota e em `/api/card-update`. O IP do visitante segue em `remoteIp` (último item de `X-Forwarded-For`).
- A tela não guarda o cartão em storage; o estado é limpo após o sucesso e ao sair da página.

## Variáveis

Mesmas do checkout: `LICENSING_API_BASE_URL`, `SITE_SERVICE_API_KEY` e `LICENSING_API_TIMEOUT_MS`. Sem elas o endpoint responde 503.

## Vídeos do PDV (fora do git)

Os clipes de `/sistema/pdv` ficam em `public/sistema/video/` (ignorado pelo git). Gere com `npm run videos` (precisa de `ffmpeg`). O `Dockerfile` instala o ffmpeg e os gera numa camada própria, antes de `COPY . .`; se falhar, o build segue e a página usa as imagens (`ThemedVideo` cai na captura quando o vídeo não carrega). O `render.yaml` (build nativo, sem ffmpeg) não gera os vídeos: o site mostra as imagens.

## Cotação antes de confirmar

`GET /api/subscribe/quote?devices=N&billingDay=15|20|30` (`server/services/subscribeQuote.js`) consulta `GET {LICENSING_API_BASE_URL}/api/v1/site/subscription/quote` (mesmos parâmetros, `X-Service-Key`) e devolve `{estimated, amount, firstChargeAmount, firstChargeDate, nextDueDate, billingDay}`.

- Valida computadores (1 a 20) e dia; 60 consultas por minuto por visitante; timeout de 4 s; cache de 30 s por escolha.
- Aceita ainda `cycle`, `method`, `addons` (separados por vírgula) e `trial=true`. Com a API nova devolve também `cycle, method, monthlyAmount, yearlySavings, trialDays, trialEndsOn, addons[{kind, name, monthlyPrice, selected}]` e `options{yearly, yearlyPaidMonths, pixMonthly, pixYearly, trialDays}`. Escolha recusada pela API (400) volta com a cotação de sempre e o que está à venda.
- A estimativa local só vale para a escolha de sempre e não traz os campos novos.
- API fora, lenta, desligada ou com resposta inválida: responde 200 com a estimativa local (`estimated: true`, `shared/plan.js` + `shared/billing.js`), em cache por 10 s. Nunca devolve erro por causa da API.
- A tela (`useQuote`, com debounce de 350 ms) mostra "Cobrado hoje" e o próximo vencimento da cotação, com "valor estimado" quando `estimated` for true; enquanto consulta, os números esmaecem sem mudar o layout.
- A vitrine de preços (`src/hooks/useOffer.js`) usa a mesma cotação, com 1 computador: teste, anual, Pix e preço de adicional só aparecem com resposta do servidor. A mensalidade cai para `shared/plan.js` quando ela não vem.
