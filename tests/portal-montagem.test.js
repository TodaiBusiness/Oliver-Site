/* Produto que o cliente monta: preço na hora, limites, carrinho e "repetir pedido" (src/pages/portal/montagem.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cabeMais, calcularMontagem, conferirLinha, escolhasDoPedido, mudarEscolha, prepararProduto, regraDaEtapa, textoDasEscolhas, textoDoPedido } from '../src/pages/portal/montagem.js';
import { chaveDoItem, readCart, writeCart } from '../src/pages/portal/cartStorage.js';

const op = (id, preco, extra = {}) => ({ id, produtoId: `p-${id}`, nome: id, preco, disponivel: true, max: null, ...extra });
const grupo = (id, minimo, maximo, opcoes, extra = {}) => ({ id, nome: id, descricao: null, minimo, maximo, gratis: 0, precoExtra: null, opcoes, ...extra });
const tamanho = grupo('Tamanho', 1, 1, [op('300', 16), op('500', 22)]);
const frutas = grupo('Frutas', 0, 4, [op('banana', 0, { max: 2 }), op('morango', 0), op('kiwi', 0, { disponivel: false })], { gratis: 2, precoExtra: 3 });
const adicionais = grupo('Adicionais', 0, null, [op('granola', 2), op('leite', 3, { precoPor: { 'p-500': 4 } })]);
const acai = prepararProduto({ id: 'a', nome: 'Açaí', preco: 0, disponivel: true, montagem: { grupos: [tamanho, frutas, adicionais] } });
const e = (...pares) => pares.map(([id, n = 1]) => ({ id, n }));
const brl = (v) => `R$ ${v}`;

test('"a partir de": a base mais o mais barato do que é obrigatório; produto simples não muda', () => {
  assert.deepEqual([acai.preco, acai.precoBase, acai.precoVaria], [16, 0, true]);
  const simples = { id: 's', preco: 5 };
  assert.equal(prepararProduto(simples), simples);
  const semCobrar = prepararProduto({ id: 'x', preco: 10, montagem: { grupos: [grupo('Ponto', 1, 1, [op('mal', 0), op('bem', 0)])] } });
  assert.deepEqual([semCobrar.preco, semCobrar.precoVaria], [10, false]);
});

test('preço: grátis na ordem do toque, depois o extra da etapa; a opção pode custar conforme o tamanho', () => {
  assert.equal(calcularMontagem(acai, e(['500'])).preco, 22);
  assert.equal(calcularMontagem(acai, e(['500'], ['banana', 2])).preco, 22);
  assert.equal(calcularMontagem(acai, e(['500'], ['banana', 2], ['morango', 2])).preco, 28);
  assert.deepEqual([...calcularMontagem(acai, e(['500'], ['banana', 2], ['morango'])).custos], [['500', 22], ['banana', 0], ['morango', 3]], 'a que saiu grátis mostra grátis');
  assert.equal(calcularMontagem(acai, e(['300'], ['leite'])).preco, 19);
  assert.equal(calcularMontagem(acai, e(['leite'], ['500'])).preco, 26, 'a ordem do toque não muda o tamanho');
});

test('diz a etapa que falta e recusa o que a loja mudou', () => {
  assert.equal(calcularMontagem(acai, []).falta, tamanho);
  assert.equal(calcularMontagem(acai, e(['300'])).ok, true);
  for (const torta of [e(['300'], ['kiwi']), e(['300'], ['sumiu']), e(['300'], ['banana', 3]), e(['300'], ['morango', 5]), e(['300'], ['500'])]) {
    assert.equal(calcularMontagem(acai, torta).ok, false, JSON.stringify(torta));
  }
});

test('escolha única troca no lugar; a de várias respeita o limite da opção e o da etapa', () => {
  assert.deepEqual(mudarEscolha(tamanho, e(['300'], ['leite']), tamanho.opcoes[1], 1), e(['500'], ['leite']));
  assert.deepEqual(mudarEscolha(frutas, e(['banana']), frutas.opcoes[0], 0), []);
  assert.equal(cabeMais(frutas, e(['banana', 2]), frutas.opcoes[0]), false);
  assert.equal(cabeMais(frutas, e(['banana', 2]), frutas.opcoes[1]), true);
  assert.equal(cabeMais(frutas, e(['banana', 2], ['morango', 2]), frutas.opcoes[1]), false);
  assert.equal(cabeMais(frutas, [], frutas.opcoes[2]), false);
});

test('a regra de cada etapa em português', () => {
  assert.equal(regraDaEtapa(tamanho, brl), 'Escolha 1');
  assert.equal(regraDaEtapa(frutas, brl), 'Escolha até 4. Os 2 primeiros são grátis; depois, R$ 3 cada');
  assert.equal(regraDaEtapa(adicionais, brl), 'Escolha quantos quiser');
  assert.equal(regraDaEtapa(grupo('x', 2, 3, []), brl), 'Escolha de 2 a 3');
  assert.equal(regraDaEtapa(grupo('x', 0, 2, [], { gratis: 2 }), brl), 'Escolha até 2, sem custo');
});

test('linha do carrinho: montada vale o preço dela; sem as escolhas, ou de produto que virou simples, não vai para a loja', () => {
  assert.deepEqual(conferirLinha(acai, { escolhas: e(['500'], ['leite']) }), { ok: true, preco: 26 });
  assert.equal(conferirLinha(acai, {}).motivo, 'escolher');
  assert.equal(conferirLinha({ id: 's', preco: 5, disponivel: true }, { escolhas: e(['500']) }).ok, false);
  assert.deepEqual(conferirLinha({ id: 's', preco: 5, disponivel: true }, {}), { ok: true, preco: 5 });
  assert.equal(conferirLinha(undefined, {}).ok, false);
  assert.equal(textoDasEscolhas(acai.montagem, e(['leite'], ['banana', 2], ['500'])), '500, 2x banana, leite');
});

test('repetir pedido: a parte grátis e a paga da mesma opção voltam a ser uma escolha', () => {
  const item = { escolhas: [{ opcaoId: '500', nome: '500 ml', quantidade: 1 }, { opcaoId: 'b', nome: 'Banana', quantidade: 1 }, { opcaoId: 'b', nome: 'Banana', quantidade: 2 }] };
  assert.deepEqual(escolhasDoPedido(item), [{ id: '500', n: 1 }, { id: 'b', n: 3 }]);
  assert.equal(textoDoPedido(item), '500 ml, 3x Banana');
});

test('o carrinho guardado mantém as montagens separadas e lê os antigos', () => {
  const guardado = new Map();
  globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) };
  try {
    writeCart('loja', [{ id: 'a', k: 'm1', qty: 1, escolhas: e(['300']) }, { id: 'a', k: 'm2', qty: 2, escolhas: e(['500']), obs: 'gelo' }, { id: 's', qty: 3 }]);
    const lido = readCart('loja');
    assert.deepEqual(lido.map(chaveDoItem), ['m1', 'm2', 's']);
    assert.deepEqual(lido[1], { id: 'a', qty: 2, obs: 'gelo', k: 'm2', escolhas: e(['500']) });
  } finally {
    delete globalThis.localStorage;
  }
});
