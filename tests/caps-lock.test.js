/* Aviso de Caps Lock na senha: só no computador, só no campo em foco e só enquanto a tecla está ligada. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCapsLock } from '../src/utils/capsLock.js';

function montar({ computador = true, comFoco = '' } = {}) {
  const doc = new EventTarget();
  doc.activeElement = comFoco ? { id: comFoco } : null;
  const caps = criarCapsLock({ document: doc, matchMedia: () => ({ matches: computador }) });
  const disparar = (nome, extra) => doc.dispatchEvent(Object.assign(new Event(nome), extra));
  return {
    caps,
    tecla: (ligado, nome = 'keydown') => disparar(nome, { getModifierState: (tecla) => tecla === 'CapsLock' && ligado }),
    semEstado: () => disparar('keydown'),
    focar: (id) => {
      const evento = new Event('focusin');
      Object.defineProperty(evento, 'target', { value: { id } });
      doc.dispatchEvent(evento);
    },
    sair: () => disparar('focusout'),
  };
}

test('avisa no campo em foco ao ligar e some ao desligar', () => {
  const t = montar({ comFoco: 'senha' });
  let avisos = 0;
  t.caps.assinar(() => (avisos += 1));
  assert.equal(t.caps.campoComAviso(), '');
  t.tecla(true);
  assert.equal(t.caps.campoComAviso(), 'senha');
  t.tecla(true);
  assert.equal(avisos, 1, 'digitar com o Caps ligado não redesenha a cada tecla');
  t.tecla(false, 'keyup');
  assert.equal(t.caps.campoComAviso(), '');
});

test('o aviso acompanha o foco e aparece antes da primeira letra', () => {
  const t = montar();
  t.caps.assinar(() => {});
  t.focar('email');
  t.tecla(true);
  t.sair();
  assert.equal(t.caps.campoComAviso(), '');
  t.focar('senha');
  assert.equal(t.caps.campoComAviso(), 'senha');
});

test('celular e tablet não mostram o aviso', () => {
  const t = montar({ computador: false, comFoco: 'senha' });
  t.caps.assinar(() => {});
  t.tecla(true);
  assert.equal(t.caps.campoComAviso(), '');
});

test('evento do preenchimento automático (sem getModifierState) não quebra nem muda o aviso', () => {
  const t = montar({ comFoco: 'senha' });
  t.caps.assinar(() => {});
  t.tecla(true);
  t.semEstado();
  assert.equal(t.caps.campoComAviso(), 'senha');
});

test('sem ninguém assinando, para de escutar o teclado', () => {
  const t = montar({ comFoco: 'senha' });
  const cancelar = t.caps.assinar(() => {});
  cancelar();
  t.tecla(true);
  assert.equal(t.caps.campoComAviso(), '');
});
