# Selo "Sob encomenda" no site de pedidos (06/12/2026)

## Skills e comandos invocados

Nenhum.

## O que foi pedido

- "no de revendedor poder vender mesmo sem estoque tbm" (pedido do dono, 06/12/2026).
- Cartões respondidos: "Opção no PDV" (desligada por padrão; só atacado e revenda), "Aceita, estoque negativo" e **"Sim, 'Sob encomenda'"**: o
  produto aparece pedível com a etiqueta "Sob encomenda".

## Objetivo

Conta de atacado ou revenda vê o produto sem estoque com o selo "Sob encomenda" e consegue pedir; o varejo não muda.

## Restrições

Preservar o comportamento atual quando a opção está desligada ou a API é antiga (sem o campo, nada muda). Sem deploy em produção.

## Checklist

- [x] BFF (`server/services/portalApi.js`) repassa `sobEncomenda` (só `true`).
- [x] Cardápio: "Sob encomenda" nas notas do item (layout novo do PR #28); janela do produto: aviso; carrinho: "· Sob encomenda".
- [x] Mock da API simula a opção (catálogo e pedido).
- [x] Teste de ponta a ponta no BFF (varejo esgotado; atacado sob encomenda e pede; opção desligada volta a esgotado).
- [x] `npm test` e `npm run build`.
- [x] Foto da tela no mock (390 px).
- [x] Docs (`docs/PORTAL_LOJA.md`).

## Estado

Feito e verificado sobre a `main` com o layout novo do cardápio (PR #28 de outro chat): `npm test` 571/571; `npm run build` ok; fotos em
`docs/evidencias/portal-sob-encomenda-*-390.png`. A primeira versão (selo sobre a foto, no layout antigo) foi refeita: o layout novo tirou o selo da
foto e usa notas abaixo do nome ("Esgotado agora", "no carrinho"); "Sob encomenda" entrou ali, na cor da loja. Por decisão do dono (cartão
"PR separado"), vai num PR próprio; o PR #24 (Render/Netlify/Neon) segue aberto e intocado. API e PDV: Panel-Desktop#88 e
Sistema-Gerenciamento-Estoque#332, mesclados; `docs/tarefas/2026-12-06-revenda-pede-sem-estoque.md` em cada um.
