/* O que o site promete precisa bater com o que o produto e o servidor fazem
   (análise final de 23/12/2026). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { INSTALL_NOTE, PLAN } from '../shared/plan.js';
import { seoFor, sitemapXml, robotsTxt } from '../shared/seo.js';
import { activeTheme } from '../src/app/useActiveTheme.js';

const raiz = join(import.meta.dirname, '..');
const ler = (caminho) => readFileSync(join(raiz, caminho), 'utf8');
const arquivos = (dir) =>
  readdirSync(join(raiz, dir)).flatMap((nome) => {
    const caminho = `${dir}/${nome}`;
    if (statSync(join(raiz, caminho)).isDirectory()) return arquivos(caminho);
    return /\.jsx?$/.test(nome) ? [caminho] : [];
  });

test('os textos legais citam o Asaas, que recebe o cartão digitado em /assinar', () => {
  assert.match(ler('src/pages/Terms.jsx'), /Asaas/);
  assert.match(ler('src/pages/Privacy.jsx'), /Asaas/);
  assert.doesNotMatch(ler('src/pages/Terms.jsx'), /Nós não recebemos nem guardamos/);
});

test('NFC-e e 99Food só aparecem com a situação escrita junto', () => {
  const situacao = /testes|em breve|quando o acesso|Em desenvolvimento/i;
  /* O cartão "Integrações de delivery" já é "Em desenvolvimento" por inteiro. */
  const celular = ler('src/data/projects.js').split("id: 'integracoes-delivery'")[0];
  const frases = celular.match(/'[^'\n]*(NFC-e|99Food)[^'\n]*'/g) ?? [];
  for (const frase of frases.filter((f) => f !== "'NFC-e'")) assert.match(frase, situacao, frase);
  assert.doesNotMatch(celular, /technologies: .*NFC-e/);
});

test('todo botão de compra leva a /assinar; /comprar fica só como link secundário nos preços', () => {
  const comLink = arquivos('src').filter((f) => /to(=|: )["']\/comprar["']/.test(ler(f)));
  assert.deepEqual(comLink, ['src/sections/Pricing.jsx']);
});

test('as telas de compra avisam da instalação obrigatória, com o valor do plano', () => {
  assert.match(INSTALL_NOTE, new RegExp(`obrigatória.*R\\$ ${PLAN.installPrice}`));
  for (const tela of ['src/components/subscribe/Summary.jsx', 'src/pages/Buy.jsx', 'src/components/subscribe/Success.jsx', 'src/pages/ThankYou.jsx']) {
    assert.match(ler(tela), /[{ ]INSTALL_NOTE\}/, tela);
  }
});

test('o prazo sem internet vem de um lugar só', () => {
  assert.equal(PLAN.offlineDays, 7);
  for (const tela of ['src/pages/Terms.jsx', 'src/data/product.js']) {
    assert.match(ler(tela), /PLAN\.offlineDays/);
    assert.doesNotMatch(ler(tela), /72\s+horas/);
  }
});

test('toda rota do React tem título próprio (nenhuma sai como 404)', () => {
  const rotas = [...ler('src/App.jsx').matchAll(/path="(\/[^"]*)"/g)].map((m) => m[1]).filter((r) => r !== '/dashboard');
  assert.ok(rotas.length > 20);
  for (const rota of rotas) {
    const caminho = rota.replace('/:slug/*', '/loja').replace('/*', '');
    assert.ok(!seoFor(caminho).notFound, rota);
  }
  assert.equal(seoFor('/redefinir-senha').noindex, true);
});

test('sitemap lista as páginas públicas e nenhuma privada; robots aponta para ele', () => {
  const xml = sitemapXml('https://loja.exemplo');
  assert.match(xml, /<loc>https:\/\/loja\.exemplo\/<\/loc>/);
  assert.match(xml, /\/assinar<\/loc>/);
  for (const [, url] of xml.matchAll(/<loc>https:\/\/loja\.exemplo([^<]*)<\/loc>/g)) assert.equal(seoFor(url).noindex, false, url);
  assert.match(robotsTxt('https://loja.exemplo'), /Sitemap: https:\/\/loja\.exemplo\/sitemap\.xml/);
});

test('tema ativo: a escolha vence a preferência do aparelho', () => {
  assert.equal(activeTheme('light', false), 'claro');
  assert.equal(activeTheme('dark', true), 'escuro');
  assert.equal(activeTheme(null, true), 'claro');
  assert.equal(activeTheme(null, false), 'escuro');
});
