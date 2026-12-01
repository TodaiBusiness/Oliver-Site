/* Ajudantes do portal v2 (finalizar e acompanhar): troco, WhatsApp, endereço, km e rótulo "saiu para entrega". */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chaveEndereco,
  definirNomesEstados,
  enderecoCompleto,
  enderecoEmLinha,
  kmTexto,
  mascaraTelefone,
  parseDinheiro,
  rotuloEtapa,
  telefoneValido,
} from '../src/pages/portal/format.js';

test('troco: aceita "100", "100,50" e "R$ 1.000,00"; vazio é null e lixo é NaN', () => {
  assert.equal(parseDinheiro('100'), 100);
  assert.equal(parseDinheiro('100,50'), 100.5);
  assert.equal(parseDinheiro('R$ 1.000,00'), 1000);
  assert.equal(parseDinheiro(''), null);
  assert.ok(Number.isNaN(parseDinheiro('cem')));
});

test('WhatsApp: só com DDD (10 ou 11 dígitos, com ou sem 55) e máscara enquanto digita', () => {
  assert.equal(telefoneValido('(11) 98888-7777'), '11988887777');
  assert.equal(telefoneValido('+55 11 98888-7777'), '11988887777');
  assert.equal(telefoneValido('98888-7777'), null);
  assert.equal(mascaraTelefone('11988887777'), '(11) 98888-7777');
  assert.equal(mascaraTelefone('1133334444'), '(11) 3333-4444');
});

test('endereço: completo com rua, número, bairro e cidade; linha e chave para não repetir', () => {
  const e = { rua: 'Rua A', numero: '1', bairro: 'Centro', cidade: 'SP', uf: 'SP' };
  assert.equal(enderecoCompleto(e), true);
  assert.equal(enderecoCompleto({ ...e, numero: ' ' }), false);
  assert.equal(enderecoEmLinha(e), 'Rua A, 1, Centro, SP - SP');
  assert.equal(enderecoEmLinha('Rua B, 2 - Centro'), 'Rua B, 2 - Centro', 'texto antigo sai como veio');
  assert.equal(chaveEndereco(e), chaveEndereco({ ...e, rua: ' rua a ' }));
  assert.equal(kmTexto(3.75), '3,8 km');
});

test('etapa "pronto": "Saiu para entrega" na entrega, "Pronto para retirar" na retirada, salvo nome da loja', () => {
  definirNomesEstados(null);
  assert.equal(rotuloEtapa('pronto', 'entrega'), 'Saiu para entrega');
  assert.equal(rotuloEtapa('pronto', 'retirada'), 'Pronto para retirar');
  definirNomesEstados({ pronto: 'Na rua', em_preparo: 'No forno' });
  assert.equal(rotuloEtapa('pronto', 'entrega'), 'Na rua');
  assert.equal(rotuloEtapa('em_preparo', 'entrega'), 'No forno');
  definirNomesEstados(null);
});

test('cadastro: corpo com as sete partes do endereço; estabelecimento sempre completa, cliente em branco ou completo', async () => {
  const { corpoCadastro, errosEnderecoCadastro } = await import('../src/pages/portal/format.js');
  const form = { type: 'revenda', name: 'Ana', email: ' ana@x.com ', phone: '11999990000', business: 'Bar', document: ' ', password: 'segredo1234', accept: true };
  const partes = { cep: '01001-000', rua: ' Praça da Sé ', numero: '100', complemento: '', bairro: 'Sé', uf: 'SP', cidade: 'São Paulo', apelido: 'x' };
  assert.deepEqual(corpoCadastro(form, partes), {
    type: 'revenda',
    name: 'Ana',
    email: 'ana@x.com',
    phone: '11999990000',
    password: 'segredo1234',
    business: 'Bar',
    address: { cep: '01001-000', rua: 'Praça da Sé', numero: '100', complemento: '', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP' },
    acceptPrivacy: true,
  });
  const cliente = corpoCadastro({ ...form, type: 'consumidor' }, {});
  assert.equal(cliente.business, undefined);
  assert.deepEqual(cliente.address, { cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' });

  assert.deepEqual(errosEnderecoCadastro(partes, true), {});
  assert.deepEqual(errosEnderecoCadastro({}, false), {}, 'cliente pode deixar em branco');
  assert.deepEqual(Object.keys(errosEnderecoCadastro({}, true)).sort(), ['endereco.bairro', 'endereco.cep', 'endereco.numero', 'endereco.rua', 'endereco.uf']);
  const metade = errosEnderecoCadastro({ cep: '0100', rua: 'Rua A' }, false);
  assert.equal(metade['endereco.cep'], 'O CEP tem 8 números.');
  assert.equal(metade['endereco.numero'], 'Informe o número ou s/n.');
  assert.equal(errosEnderecoCadastro({ ...partes, cidade: '' }, true)['endereco.cidade'], 'Escolha a cidade.');
});
