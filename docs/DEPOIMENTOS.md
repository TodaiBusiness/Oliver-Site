# Depoimentos de clientes

A seção "O que os clientes dizem" fica pronta no início, em `/sistema` e nas páginas por ramo, mas **só aparece quando existe
pelo menos um depoimento autorizado**. Hoje a lista está vazia e a seção não aparece.

## Regras

- Só entra o que um cliente de verdade disse, com as palavras dele. Nada de completar, melhorar ou inventar.
- O cliente precisa ter autorizado publicar o texto, o nome, a loja e a foto (se houver).
- Guarde a autorização (a mensagem, o e-mail ou o termo) fora do site. No site vai só a data e o meio.
- O arquivo é público: não escreva telefone, e-mail nem CPF nele.

## Como adicionar

1. Peça a autorização ao cliente por escrito. Exemplo: "Posso publicar este texto no site da TODAI, com o seu nome e o da loja?"
2. Abra `src/data/depoimentos.js`.
3. Copie o modelo do comentário para dentro de `DEPOIMENTOS = []` e troque os textos.
4. Preencha `autorizacao.data` (`AAAA-MM-DD`) e `autorizacao.como`. Sem os dois, o depoimento não aparece.
5. Se tiver foto, salve uma imagem quadrada, de 200 pixels ou mais, em `public/depoimentos/` e aponte em `foto`.
6. Rode `npm test`: um depoimento sem autorização completa reprova.

`ramo` é opcional. Preenchido com o slug de `shared/ramos.js` (por exemplo `mercado-e-mercearia`), o depoimento também aparece na
página daquele ramo.

## Como tirar

Apague a entrada do arquivo. Se era a única, a seção some sozinha.
