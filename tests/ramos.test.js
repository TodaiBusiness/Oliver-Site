/* Páginas por ramo: o que aparece, para quem e só com o que existe. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { RAMOS_NAV } from '../shared/ramos.js';
import { seoFor, sitemapXml } from '../shared/seo.js';
import { FOOTER_GROUPS, MAIN_NAV } from '../src/data/nav.js';
import { RAMOS } from '../src/data/ramos.js';
import { abrirVite } from './ajuda-render.js';

const publico = join(import.meta.dirname, '..', 'public');
let vite;
before(async () => {
  vite = await abrirVite();
});
after(() => vite.fechar());

test('cada ramo tem título, descrição, sitemap, menu e rodapé', () => {
  const xml = sitemapXml('https://loja.exemplo');
  const menu = MAIN_NAV.find((item) => item.to === '/sistema').items.map((item) => item.to);
  const rodape = FOOTER_GROUPS.flatMap((grupo) => grupo.links).map((link) => link.to);
  assert.ok(RAMOS_NAV.length >= 4);
  assert.equal(new Set(RAMOS_NAV.map((ramo) => ramo.seo.title)).size, RAMOS_NAV.length);
  for (const { to, slug, seo } of RAMOS_NAV) {
    assert.equal(to, `/sistema/${slug}`);
    assert.deepEqual(seoFor(to), { ...seo, noindex: false });
    assert.ok(seo.title.length <= 70 && seo.description.length <= 170, slug);
    assert.ok(xml.includes(`https://loja.exemplo${to}</loc>`), slug);
    assert.ok(menu.includes(to) && rodape.includes(to), slug);
  }
});

test('cada ramo tem conteúdo próprio, dores e mudanças em par e telas que existem', () => {
  assert.equal(new Set(RAMOS.map((ramo) => ramo.title)).size, RAMOS.length);
  for (const ramo of RAMOS) {
    assert.equal(ramo.dores.length, ramo.mudancas.length, ramo.slug);
    assert.ok(ramo.funcoes.length >= 4 && ramo.faq.length >= 4, ramo.slug);
    for (const { base, alt } of [ramo.principal, ...ramo.celulares]) {
      const imagens = /\.webp$/.test(base) ? [base] : [`${base}-claro.webp`, `${base}-escuro.webp`];
      for (const imagem of imagens) assert.ok(existsSync(join(publico, imagem)), imagem);
      assert.ok(alt.length > 10, base);
    }
  }
});

test('nos ramos, NFC-e e 99Food só aparecem com a situação escrita junto', () => {
  const situacao = /fase de testes|em breve/i;
  for (const ramo of RAMOS) {
    const textos = [
      ramo.title, ramo.lead, ramo.seo.description, ramo.hint, ...ramo.dores, ...ramo.mudancas,
      ...ramo.funcoes.map((f) => `${f.title} ${f.text}`), ...ramo.faq.map((f) => `${f.q} ${f.a}`),
    ];
    for (const texto of textos.filter((t) => /NFC-e|99Food/.test(t))) assert.match(texto, situacao, `${ramo.slug}: ${texto}`);
  }
});

test('a página do ramo leva para /assinar e avisa da instalação obrigatória', async () => {
  const { default: Ramo } = await vite.carregar('/src/pages/Ramo.jsx');
  for (const ramo of RAMOS) {
    const html = vite.html(Ramo, {}, `${ramo.to}/`);
    assert.ok(html.includes(ramo.title), ramo.slug);
    assert.match(html, /href="\/assinar"/);
    assert.match(html, /instalação é obrigatória/);
    for (const outro of RAMOS.filter((item) => item !== ramo)) assert.ok(html.includes(`href="${outro.to}"`), outro.to);
  }
});
