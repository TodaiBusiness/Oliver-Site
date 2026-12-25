# Instalação na primeira cobrança e devolução em 7 dias (25/12/2026)

## Pedido

1. "os 550 reais de instalação (preço negociável) são pagos logo quando o cliente assina nosso software, e depois é cobrado por mensalidade".
2. "7 dias para ele poder reembolsar o dinheiro [...] não vai ter esse período de 7 dias de teste, ele vai ter que assinar mesmo".
   Sobre anunciar como "7 dias grátis": o site diz "7 dias para testar: se não gostar, devolvemos tudo", porque a pessoa é cobrada.

## Checklist

- [x] `/assinar` mostra e cobra mensalidade + instalação hoje; depois, só a mensalidade
- [x] Link com instalação negociada (`?oferta=`)
- [x] Teste grátis e regra "até 23h59" fora do site, dos termos e das dúvidas
- [x] Devolução total em 7 dias, com a instalação, nos preços, na compra e nos termos
- [x] Cobrança desligada: WhatsApp e Mercado Pago no lugar do formulário

## Estado

Testes do site e build sem falhas; telas olhadas em 390 px (claro) e 1280 px (escuro) com a API simulada. A cobrança em si é da API
(Panel-Desktop, `docs/ASSINATURA_ASAAS.md`). Falta a compra real com o Asaas ligado (P-096 e P-098).
