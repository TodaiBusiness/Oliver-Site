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
- [x] Cardápio: selo na foto; janela do produto: aviso; carrinho: "· Sob encomenda".
- [x] Mock da API simula a opção (catálogo e pedido).
- [x] Teste de ponta a ponta no BFF (varejo esgotado; atacado sob encomenda e pede; opção desligada volta a esgotado).
- [x] `npm test` e `npm run build`.
- [x] Foto da tela no mock (390 px).
- [x] Docs (`docs/PORTAL_LOJA.md`).

## Estado

Feito e verificado: `npm test` 556/556; `npm run build` ok; fotos em `docs/evidencias/portal-sob-encomenda-*-390.png` (a primeira foto mostrou o
texto do selo invisível e em duas linhas: corrigido com `--p-on-accent` e uma linha só). API e PDV: Panel-Desktop e sistema-gerenciamento-estoque,
mesma data, `docs/tarefas/2026-12-06-revenda-pede-sem-estoque.md` em cada um.
