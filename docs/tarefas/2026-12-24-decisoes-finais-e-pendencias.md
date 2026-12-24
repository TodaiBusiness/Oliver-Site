# Decisões finais do dono e fechamento das pendências (24/12/2026)

**Pedido do dono:**

1. Instalação no teste grátis: "concordo, faça sua recomendação" (só é cobrada de quem continua depois do teste).
2. Cancelamento: "os meses que ele já pagou vão valer para ele poder utilizar, mas não podemos devolver o dinheiro, só se ele tiver cancelado
   no dia, sempre vai poder cancelar até as 23h59 do dia respectivo".
3. CNPJ no site: "ainda não vamos desenvolver [...] vamos abrir CNPJ apenas no ano que vem".
4. "Finalize todas as pendências em aberto."

**Restrição:** nada vai para a `main` antes de a API nova estar no ar e o Asaas ligado (P-288 do Panel-Desktop).

## Checklist

- [x] Texto da instalação no teste: resumo, confirmação, preços, dúvidas e termos (`TRIAL_INSTALL_NOTE` em `shared/plan.js`).
- [x] Regra de cancelamento num texto só (`CANCEL_NOTE`): `/assinar`, `/comprar`, dúvidas; por extenso nos termos, seção 7.
- [x] O direito de desistir em 7 dias, para quem é consumidor pela lei, continua nos termos: contrato não tira direito previsto em lei.
- [x] Razão social sem "Ltda", porque a empresa ainda não foi aberta. P-095 adiada para 2027.
- [x] P-020 e P-091 (código no site, na API e no Panel).
- [x] P-017, P-090 e P-092 conferidas e encerradas.
- [x] Site: 687 testes aprovados e build. Preços, `/assinar`, `/comprar` e termos olhados em 390 px claro e 1280 px escuro.
