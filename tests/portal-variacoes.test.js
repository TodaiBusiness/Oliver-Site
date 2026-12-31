/* Cor, tamanho etc. no cardápio: as combinações viram um item e a escolha leva ao produto certo (src/pages/portal/variacoes.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  atributosDaGrade,
  escolhaInicial,
  escolher,
  fotoDaEscolha,
  fotoDoValor,
  gradesPorProduto,
  juntarVariacoes,
  produtoDaEscolha,
  resumoDaGrade,
  valorDisponivel,
} from '../src/pages/portal/variacoes.js';
import { amostraDe, corDoNome, ehAtributoDeCor } from '../src/pages/portal/cores.js';

const TAM = ['P', 'M', 'G'];
const camiseta = (cor, tamanho, extra = {}) => ({
  id: `${cor}-${tamanho}`,
  nome: `Camiseta ${cor} ${tamanho}`,
  categoria: 'Roupas',
  unidade: 'un',
  preco: 50,
  disponivel: true,
  imagemUrl: null,
  variacao: { grupoId: '7', grupo: 'Camiseta', valores: [{ atributo: 'Cor', valor: cor, ordem: cor === 'Preto' ? 0 : 1 }, { atributo: 'Tamanho', valor: tamanho, ordem: TAM.indexOf(tamanho) }] },
  ...extra,
});
const bone = { id: 'bone', nome: 'Boné', categoria: 'Acessórios', unidade: 'un', preco: 30, disponivel: true };
/* Branco G não existe; Branco M está esgotado; Preto G custa mais. */
const lista = [camiseta('Branco', 'M', { disponivel: false }), camiseta('Preto', 'G', { preco: 60 }), bone, camiseta('Preto', 'P'), camiseta('Preto', 'M'), camiseta('Branco', 'P')];
const grades = gradesPorProduto(lista);
const opcoes = grades.get('Preto-P');
const atributos = atributosDaGrade(opcoes);

test('as combinações viram um item só, no lugar da primeira; o produto simples não muda', () => {
  const itens = juntarVariacoes(lista, grades);
  assert.deepEqual(itens.map((i) => i.nome), ['Camiseta', 'Boné']);
  assert.equal(itens[1], bone);
  assert.deepEqual([itens[0].preco, itens[0].precoVaria, itens[0].disponivel, itens[0].opcoes.length], [50, true, true, 5]);
  assert.deepEqual(atributos, [{ nome: 'Cor', valores: ['Preto', 'Branco'] }, { nome: 'Tamanho', valores: ['P', 'M', 'G'] }]);
  assert.equal(resumoDaGrade(atributos), '2 cores, 3 tamanhos');
  assert.equal(juntarVariacoes([bone], gradesPorProduto([bone])).length, 1);
});

test('combinação sozinha no cardápio é um produto comum, e grades diferentes não se misturam', () => {
  assert.equal(gradesPorProduto([camiseta('Preto', 'P'), bone]).size, 0);
  const outra = camiseta('Preto', 'P', { id: 'x', variacao: { ...camiseta('Preto', 'P').variacao, grupoId: '8' } });
  assert.equal(gradesPorProduto([camiseta('Preto', 'P'), outra]).size, 0);
});

test('a busca que acha uma combinação traz a grade inteira já com ela marcada; achando várias, não escolhe por ninguém', () => {
  const uma = juntarVariacoes([lista[4]], grades)[0];
  assert.equal(uma.opcoes.length, 5);
  assert.deepEqual(escolhaInicial(uma.atributos, uma.escolhido), { Cor: 'Preto', Tamanho: 'M' });
  const varias = juntarVariacoes([lista[3], lista[4]], grades)[0];
  assert.equal(varias.escolhido, null);
  assert.deepEqual(escolhaInicial(varias.atributos, null), {});
  assert.deepEqual(escolhaInicial([{ nome: 'Cor', valores: ['Preto'] }, { nome: 'Tamanho', valores: ['P', 'M'] }], null), { Cor: 'Preto' });
});

test('só há produto com todos os atributos escolhidos, e é o da combinação exata', () => {
  assert.equal(produtoDaEscolha(opcoes, atributos, {}), null);
  assert.equal(produtoDaEscolha(opcoes, atributos, { Cor: 'Preto' }), null);
  assert.equal(produtoDaEscolha(opcoes, atributos, { Cor: 'Preto', Tamanho: 'G' }).id, 'Preto-G');
});

test('trocar para o que não existe junto desmarca o outro atributo, em vez de montar uma combinação falsa', () => {
  assert.deepEqual(escolher(opcoes, atributos, { Cor: 'Preto', Tamanho: 'M' }, 'Cor', 'Branco'), { Cor: 'Branco', Tamanho: 'M' });
  assert.deepEqual(escolher(opcoes, atributos, { Cor: 'Preto', Tamanho: 'G' }, 'Cor', 'Branco'), { Cor: 'Branco' });
});

test('o valor aparece esgotado conforme o que já foi escolhido', () => {
  assert.equal(valorDisponivel(opcoes, {}, 'Tamanho', 'M'), true);
  assert.equal(valorDisponivel(opcoes, { Cor: 'Branco' }, 'Tamanho', 'M'), false, 'esgotado');
  assert.equal(valorDisponivel(opcoes, { Cor: 'Branco' }, 'Tamanho', 'G'), false, 'não existe');
  assert.equal(valorDisponivel(opcoes, { Cor: 'Preto' }, 'Tamanho', 'M'), true);
});

test('foto: a da combinação, a da mesma cor ou a única; nunca a de outra cor', () => {
  const com = (ids) => opcoes.map((o) => ({ ...o, imagemUrl: ids.includes(o.id) ? `/${o.id}` : null }));
  const foto = (ids, escolha) => fotoDaEscolha(com(ids), atributos, escolha);
  assert.equal(foto(['Preto-M', 'Branco-P'], { Cor: 'Preto', Tamanho: 'M' }), '/Preto-M');
  assert.equal(foto(['Preto-M', 'Branco-P'], { Cor: 'Preto', Tamanho: 'G' }), '/Preto-M');
  assert.equal(foto(['Preto-M', 'Preto-P'], { Cor: 'Branco', Tamanho: 'P' }), null);
  assert.equal(foto(['Preto-M'], { Cor: 'Branco', Tamanho: 'P' }), '/Preto-M');
  assert.equal(foto([], {}), null);
});

test('amostra de cor: sai do nome; sem cor no nome, da foto daquela opção; nunca inventa', () => {
  assert.equal(corDoNome('Preto'), corDoNome('PRETO fosco'));
  assert.notEqual(corDoNome('Azul marinho'), corDoNome('Azul'), 'nome composto antes do simples');
  assert.equal(corDoNome('Azul-bebê'.replace('-', ' ')), corDoNome('azul bebe'));
  for (const valor of ['Preto e branco', 'Preto/Branco', 'Café com leite', 'Tom 02', '', null]) assert.equal(corDoNome(valor), null, String(valor));
  assert.deepEqual(['Cor', 'Cores', 'Cor da armação', 'Tonalidade', 'Corte', 'Tamanho', 'Sabor'].map(ehAtributoDeCor), [true, true, true, true, false, false, false]);

  const tom = (valor, imagemUrl) => ({ imagemUrl, variacao: { valores: [{ atributo: 'Tom', valor, ordem: 0 }] } });
  const base = [tom('Tom 01', '/a.png'), tom('Tom 02', null)];
  assert.deepEqual(amostraDe('Tom', 'Tom 01', () => fotoDoValor(base, 'Tom', 'Tom 01')), { foto: '/a.png' });
  assert.equal(amostraDe('Tom', 'Tom 02', () => fotoDoValor(base, 'Tom', 'Tom 02')), null, 'sem foto própria, não mostra a de outro tom');
  assert.equal(amostraDe('Sabor', 'Laranja'), null, 'laranja aqui é sabor');
});
