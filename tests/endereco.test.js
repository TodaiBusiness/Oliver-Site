/* Endereço brasileiro (shared/endereco.js): linha do endereço, máscara do CEP, UF e cidade sem acento. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { UFS, acharCidade, cepValido, comporEndereco, enderecoInteiro, mascaraCep, normalizarNome, ufValida } from '../shared/endereco.js';

const municipios = JSON.parse(readFileSync(new URL('../src/data/municipios-br.json', import.meta.url), 'utf8'));

test('linha do endereço: "{rua}, {numero} - {complemento}, {bairro}, {cidade} - {uf}, {cep}"', () => {
  const e = { cep: '01001000', rua: 'Praça da Sé', numero: '100', complemento: 'apto 3', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP' };
  assert.equal(comporEndereco(e), 'Praça da Sé, 100 - apto 3, Sé, São Paulo - SP, 01001-000');
  assert.equal(comporEndereco({ ...e, complemento: '  ' }), 'Praça da Sé, 100, Sé, São Paulo - SP, 01001-000');
  assert.equal(comporEndereco({ ...e, numero: 's/n', complemento: '' }), 'Praça da Sé, s/n, Sé, São Paulo - SP, 01001-000');
  /* Endereço antigo (sem CEP nem UF): sem vírgula sobrando. */
  assert.equal(comporEndereco({ rua: 'Rua A', numero: '1', bairro: 'Centro', cidade: 'Taubaté' }), 'Rua A, 1, Centro, Taubaté');
  assert.equal(comporEndereco({ ...e, cep: '0100' }), 'Praça da Sé, 100 - apto 3, Sé, São Paulo - SP', 'CEP incompleto não entra');
  assert.equal(comporEndereco('Rua Y, 45 '), 'Rua Y, 45');
  assert.equal(comporEndereco(null), '');
});

test('CEP: máscara 00000-000 enquanto digita e validação de 8 dígitos', () => {
  assert.equal(mascaraCep('01001'), '01001');
  assert.equal(mascaraCep('010010'), '01001-0');
  assert.equal(mascaraCep('01001000'), '01001-000');
  assert.equal(mascaraCep('01001-0009999'), '01001-000');
  assert.equal(mascaraCep('ab01c001000'), '01001-000');
  assert.equal(cepValido('01001-000'), '01001000');
  assert.equal(cepValido('0100100'), null);
});

test('UF: as 27, com sigla e nome; sigla inválida vira vazio', () => {
  assert.equal(UFS.length, 27);
  assert.deepEqual(UFS.map((u) => u.sigla), municipios.ufs.map((u) => u.sigla).sort());
  assert.equal(ufValida('sp'), 'SP');
  assert.equal(ufValida('XX'), '');
  for (const { sigla } of UFS) assert.ok(municipios.cidades[sigla].length > 0, sigla);
});

test('cidade: acha a da lista mesmo com diferença de acento ou maiúscula', () => {
  const sp = municipios.cidades.SP;
  assert.equal(acharCidade(sp, 'São Paulo'), 'São Paulo');
  assert.equal(acharCidade(sp, 'SAO PAULO'), 'São Paulo');
  assert.equal(acharCidade(sp, 'sao paulo '), 'São Paulo');
  assert.equal(acharCidade(sp, 'Santa Barbara D’Oeste'), "Santa Bárbara d'Oeste");
  assert.equal(acharCidade(municipios.cidades.PR, 'Foz do Iguacu'), 'Foz do Iguaçu');
  assert.equal(acharCidade(sp, 'Belo Horizonte'), null, 'cidade de outra UF não vale');
  assert.equal(acharCidade(sp, ''), null);
  assert.equal(normalizarNome('  Mogi-Guaçu '), 'mogi guacu');
});

test('endereço inteiro: CEP, rua, número, bairro, UF e cidade', () => {
  const e = { cep: '01001-000', rua: 'Praça da Sé', numero: 's/n', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP' };
  assert.equal(enderecoInteiro(e), true);
  assert.equal(enderecoInteiro({ ...e, cep: '' }), false);
  assert.equal(enderecoInteiro({ ...e, uf: '' }), false);
  assert.equal(enderecoInteiro({ rua: 'Rua A', numero: '1', bairro: 'Centro', cidade: 'Taubaté' }), false);
});
