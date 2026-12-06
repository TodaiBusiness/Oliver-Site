# Mesclar a remoção de Render, Netlify e Neon (PR #24)

## Skills e comandos invocados

Nenhum.

## O que foi pedido

"pode fazer a sugestão um e três e depois mescle". A sugestão 3: mesclar o PR #24 (Remove Render, Netlify e Neon; aberto desde 01/12/2026).

## Objetivo

O PR #24 na `main`, conferido contra a `main` de hoje (que andou com o catálogo novo, #28, e o "Sob encomenda", #29).

## Restrições

Nada de deploy. Sem mudar comportamento além do que o PR já faz.

## Checklist

- [x] Conferir se o PR junta sem conflito com a `main` atual (junta).
- [x] Procurar o que sobrou de Render/Netlify/Neon no código (só o teste que garante que `RENDER_EXTERNAL_URL` não vale mais).
- [x] Atualizar os documentos vivos que ainda descreviam a função do Netlify e o `RENDER_EXTERNAL_URL` (`docs/SEGURANCA.md`,
      `docs/VISITANTES.md`); documentos de tarefa antigos ficam como histórico.
- [x] `npm ci`, `npm test` e `npm run build` no resultado da junção com a `main`.
- [x] Marcar pronto e mesclar.

## Estado

Concluída. Na junção do PR com a `main` de 06/12/2026 (`d62bc45`): `npm test` 567/567 (a `main` tinha 571; o PR tira os 4 testes de
`render.yaml`, `netlify.toml` e do redirect do Netlify), `npm run build` ok, e a API local (`scripts/dev-api.mjs`, SQLite) subiu e respondeu
`/api/health` 200. GitHub Actions fora (cobrança recusando os jobs); a validação local vale por ele. Falta só o dono apagar o serviço do Render
(P-012 e P-149 do Panel-Desktop).
