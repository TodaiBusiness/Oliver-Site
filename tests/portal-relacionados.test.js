/* "Leve também": o que sugerir na janela do produto e no carrinho (src/pages/portal/relacionados.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levarComCarrinho, levarComProduto } from '../src/pages/portal/relacionados.js';
import { gradesPorProduto } from '../src/pages/portal/variacoes.js';

const p = (id, extra = {}) => ({ id, nome: id, preco: 5, unidade: 'un', disponivel: true, ...extra });
const camiseta = (tamanho, extra = {}) =>
  p(`camiseta-${tamanho}`, { variacao: { grupoId: '7', grupo: 'Camiseta', valores: [{ atributo: 'Tamanho', valor: tamanho, ordem: 0 }] }, relacionados: ['bone'], ...extra });
const produtos = [
  p('cafe', { relacionados: ['suco', 'leite', 'sumiu', 'pao', 'bolo', 'agua'] }),
  p('pao', { relacionados: ['leite', 'agua'] }),
  p('leite'), p('bolo'), p('agua'), p('suco', { disponivel: false }),
  p('acai', { montagem: { grupos: [] }, relacionados: ['agua'] }),
  p('bone', { relacionados: ['camiseta-P', 'acai', 'agua'] }),
  camiseta('P'), camiseta('M', { relacionados: ['camiseta-P', 'bone'] }),
];
const catalogo = (...noCarrinho) => ({ produtos, grades: gradesPorProduto(produtos), noCarrinho: new Set(noCarrinho) });
const produto = (id) => produtos.find((x) => x.id === id);
const ids = (lista) => lista.map((x) => x.id);

test('na janela: na ordem da loja, sem o esgotado, o que saiu do catálogo e o que já está no carrinho', () => {
  assert.deepEqual(ids(levarComProduto(produto('cafe'), catalogo())), ['leite', 'pao', 'bolo']);
  assert.deepEqual(ids(levarComProduto(produto('cafe'), catalogo('leite'))), ['pao', 'bolo', 'agua']);
  assert.deepEqual(levarComProduto(produto('leite'), catalogo()), [], 'sem vendas juntas, nada');
});

test('a grade é sugerida inteira, sem cor marcada, e nunca sugere a si mesma', () => {
  const [grade] = levarComProduto(produto('bone'), catalogo());
  assert.deepEqual([grade.id, grade.opcoes.length, grade.escolhido], ['grade:7', 2, null]);
  assert.deepEqual(ids(levarComProduto(produto('bone'), catalogo('camiseta-M'))), ['acai', 'agua'], 'uma cor no carrinho já basta');
  assert.deepEqual(ids(levarComProduto(produto('camiseta-M'), catalogo())), ['bone']);
  assert.deepEqual(ids(levarComProduto(grade, catalogo())), ['bone']);
});

test('no carrinho: ganha o que combina com mais itens; só o que entra com um toque', () => {
  assert.deepEqual(levarComCarrinho(catalogo()), []);
  assert.deepEqual(ids(levarComCarrinho(catalogo('cafe', 'pao'))), ['leite', 'agua', 'bolo']);
  assert.deepEqual(ids(levarComCarrinho(catalogo('bone'))), ['agua'], 'grade e montável ficam para a janela do produto');
});
