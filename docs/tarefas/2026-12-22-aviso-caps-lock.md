# Aviso de Caps Lock na senha (22/12/2026)

Pedido do dono: avisar que o Caps Lock está ligado na digitação da senha, só no computador, em toda a TodaiBusiness. O documento completo (pedido, respostas e
onde não entra) está no repositório Sistema-Gerenciamento-Estoque, em `docs/tarefas/2026-12-22-aviso-caps-lock.md`.

- **Resultado esperado:** "Caps Lock ligado" embaixo do campo de senha, só enquanto a tecla está ligada.
- **Como ficou:** `src/utils/capsLock.js` escuta a tecla e `src/components/AvisoCapsLock.jsx` mostra. Vale no login, cadastro, redefinir senha, segurança e portal da loja. Sem mouse (celular e tablet), nada aparece.
- **Conferido:** 572 de 572 testes e build; navegador real com a tecla de verdade, claro e escuro, no login, no cadastro e no portal da loja; celular simulado sem aviso. No Linux o navegador só informa que a tecla foi desligada na tecla seguinte; Windows e Mac não foram testados no navegador.
- **Estado:** pronto na branch `claude/happy-bohr-lilopm`. Falta só o dono autorizar a branch principal.
