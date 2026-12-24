# Ideias aprovadas em 24/12/2026: a parte do site

**Pedido do dono:** "Pode fazer todas as ideias que você tinha me dado de sugestão aqui. Implemente todas elas [...] que não haja nenhum
bugs, nenhum erro relacionado a elas."

O pedido completo e o contrato entre o site e a API ficam no Panel-Desktop, em `docs/tarefas/2026-12-24-ideias-aprovadas.md`.

**Objetivo:** vender sem conversa (adicionais, teste grátis, Pix e anual), deixar o cliente trocar o cartão sozinho e falar com cada ramo.

**Restrições:** depoimento nunca é inventado; dado de cartão não é gravado nem registrado; nada vai para a `main` sem o sim do dono.

## Checklist

- [x] Adicionais na assinatura (`/assinar`), só os que a API disser que estão à venda.
- [x] Página de troca do cartão (`/trocar-cartao`) e botão em "Minha licença".
- [x] Teste grátis no cartão; vai como `trial=true` só quando a tela o mostrou.
- [x] Pix com QR Code e copia e cola, que confere sozinho até cair; plano anual.
- [x] Páginas por ramo e espaço de depoimentos, que só aparece com depoimento real e autorizado (`docs/DEPOIMENTOS.md`).
- [x] Testes do projeto e build.
- [x] Site ligado à API de verdade, com o Asaas simulado: teste grátis com adicional, anual, cartão recusado, CNPJ repetido, Pix até cair,
  "Minha licença" pelo link do e-mail e troca do cartão.

## O que não dá para conferir daqui

Asaas de verdade (sandbox ou produção) e o cartão real: P-096.

## Ordem de publicação

A API nova vai ao ar **antes** do site. Um site antigo com a API nova continua vendendo como hoje, sem teste grátis.
