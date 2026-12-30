/* Venda por peso, busca do cardápio, favoritos e categorias dos serviços (src/pages/portal). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agruparPorCategoria,
  buscarProdutos,
  observacaoPorValor,
  pesoPorValor,
  pesosRapidos,
  pesoTexto,
  quantidadeTexto,
  vendidoPorPeso,
} from '../src/pages/portal/format.js';
import { alternarFavorito, lerFavoritos, produtosFavoritos } from '../src/pages/portal/favoritos.js';

test('só o que é vendido por quilo é tratado como peso', () => {
  assert.equal(vendidoPorPeso('kg'), true);
  assert.equal(vendidoPorPeso(' KG '), true);
  for (const u of ['un', 'g', 'L', 'pct', '', null, undefined]) assert.equal(vendidoPorPeso(u), false);
  assert.equal(pesoTexto(0.5), '500 g');
  assert.equal(pesoTexto(1.5), '1,5 kg');
  assert.equal(quantidadeTexto(0.25, 'kg'), '250 g');
  assert.equal(quantidadeTexto(3, 'un'), '3×');
});

test('pesos rápidos só oferecem o que a API aceita (múltiplo do passo)', () => {
  assert.deepEqual(pesosRapidos(0.1), [0.3, 0.5, 1, 1.5]);
  assert.deepEqual(pesosRapidos(0.5), [0.5, 1, 1.5, 2]);
  assert.deepEqual(pesosRapidos(0.25), [0.25, 0.5, 1, 1.5]);
  assert.deepEqual(pesosRapidos(1), [1, 2]);
});

test('pedir por valor nunca passa do que o cliente quer gastar', () => {
  assert.equal(pesoPorValor(30, 39.9, 0.1), 0.7); // 0,8 kg custaria R$ 31,92
  assert.equal(pesoPorValor(30, 30, 0.1), 1); // valor exato não perde um passo por arredondamento
  assert.equal(pesoPorValor(29.7, 9.9, 0.1), 3);
  assert.equal(pesoPorValor(3, 39.9, 0.1), 0);
  for (const ruim of [0, -1, NaN, undefined]) assert.equal(pesoPorValor(ruim, 10, 0.1), 0);
  assert.equal(pesoPorValor(10, 0, 0.1), 0);
  for (let v = 5; v < 200; v += 3.7) for (const preco of [7.9, 39.9, 64.5]) assert.ok(pesoPorValor(v, preco, 0.1) * preco <= v + 0.005);
});

test('o aviso de valor entra, troca e sai sem apagar o que o cliente escreveu', () => {
  const um = observacaoPorValor('moída duas vezes', 30);
  assert.equal(um, 'Quero R$ 30,00 deste item. moída duas vezes');
  const dois = observacaoPorValor(um, 1250.5);
  assert.equal(dois, 'Quero R$ 1.250,50 deste item. moída duas vezes');
  assert.equal(observacaoPorValor(dois, null), 'moída duas vezes');
  assert.equal(observacaoPorValor('', 30), 'Quero R$ 30,00 deste item.');
  assert.equal(observacaoPorValor('Quero bem gelado', null), 'Quero bem gelado');
});

test('busca sem acento, em qualquer ordem, com o nome primeiro', () => {
  const produtos = [
    { id: 1, nome: 'Pão de queijo', descricao: 'Vai bem com café', categoria: 'Padaria' },
    { id: 2, nome: 'Café torrado 500 g', categoria: 'Mercearia' },
    { id: 3, nome: 'Refrigerante cola 2 L', categoria: 'Bebidas' },
  ];
  assert.deepEqual(buscarProdutos(produtos, 'CAFE').map((p) => p.id), [2, 1]);
  assert.deepEqual(buscarProdutos(produtos, '2 cola').map((p) => p.id), [3]);
  assert.deepEqual(buscarProdutos(produtos, 'cola bebidas').map((p) => p.id), [3]);
  assert.deepEqual(buscarProdutos(produtos, 'nada'), []);
  assert.equal(buscarProdutos(produtos, '  '), produtos);
});

test('categorias só viram título quando há mais de uma', () => {
  const itens = [{ id: 1, categoria: 'Cabelo' }, { id: 2, categoria: null }, { id: 3, categoria: 'Barba' }, { id: 4, categoria: 'Cabelo' }];
  assert.deepEqual(agruparPorCategoria(itens).map(([n, l]) => [n, l.map((i) => i.id)]), [['Cabelo', [1, 4]], ['Barba', [3]], ['Outros', [2]]]);
  assert.deepEqual(agruparPorCategoria([{ id: 1, categoria: 'Cabelo' }, { id: 2 }]).map(([n, l]) => [n, l.length]), [['', 2]]);
  assert.deepEqual(agruparPorCategoria([]), []);
});

test('favoritos ficam separados por loja e somem com o produto que saiu do cardápio', () => {
  const dados = new Map();
  globalThis.localStorage = { getItem: (k) => dados.get(k) ?? null, setItem: (k, v) => dados.set(k, v), removeItem: (k) => dados.delete(k) };
  try {
    alternarFavorito('loja-a', 'p1');
    assert.deepEqual(alternarFavorito('loja-a', 'p2'), ['p2', 'p1']);
    assert.deepEqual(lerFavoritos('loja-b'), []);
    assert.deepEqual(produtosFavoritos(lerFavoritos('loja-a'), [{ id: 'p1' }, { id: 'p3' }]), [{ id: 'p1' }]);
    alternarFavorito('loja-a', 'p2');
    assert.deepEqual(alternarFavorito('loja-a', 'p1'), []);
    assert.equal(dados.size, 0);
    dados.set('todai-portal-favoritos:loja-a', '{quebrado');
    assert.deepEqual(lerFavoritos('loja-a'), []);
  } finally {
    delete globalThis.localStorage;
  }
  assert.deepEqual(lerFavoritos('loja-a'), []); // sem armazenamento, nada quebra
});
