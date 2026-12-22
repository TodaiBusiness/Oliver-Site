/*
 * Estado do Caps Lock para os campos de senha.
 *
 * O navegador não diz se o teclado tem a luz do Caps Lock, só se ele está ligado, e apenas dentro de um evento de tecla ou
 * de mouse. Por isso o estado fica guardado aqui, num lugar só para a página inteira, e cada campo pergunta se o aviso é dele.
 */

const COMPUTADOR = '(hover: hover) and (pointer: fine)';
const CAPTURA = { capture: true };

export function criarCapsLock(janela) {
  const { document: doc } = janela;
  const ouvintes = new Set();
  let ligado = false;
  let foco = '';
  let campo = '';

  const publicar = () => {
    /* Celular e tablet têm toque como ponteiro principal: neles o aviso não aparece. */
    const novo = ligado && janela.matchMedia(COMPUTADOR).matches ? foco : '';
    if (novo === campo) return;
    campo = novo;
    ouvintes.forEach((avisar) => avisar());
  };

  const aoUsar = (evento) => {
    /* O preenchimento automático dispara "keydown" sem getModifierState. */
    if (typeof evento.getModifierState !== 'function') return;
    ligado = evento.getModifierState('CapsLock');
    publicar();
  };
  const aoFocar = (evento) => {
    foco = evento.target?.id ?? '';
    publicar();
  };
  const aoSair = () => {
    foco = '';
    publicar();
  };

  const EVENTOS = [
    ['keydown', aoUsar],
    ['keyup', aoUsar],
    ['mousedown', aoUsar],
    ['focusin', aoFocar],
    ['focusout', aoSair],
  ];

  return {
    /** Id do campo que deve mostrar o aviso agora; vazio quando nenhum. */
    campoComAviso: () => campo,
    assinar(avisar) {
      if (!ouvintes.size) {
        ligado = false;
        foco = doc.activeElement?.id ?? '';
        campo = '';
        EVENTOS.forEach(([nome, tratar]) => doc.addEventListener(nome, tratar, CAPTURA));
      }
      ouvintes.add(avisar);
      return () => {
        ouvintes.delete(avisar);
        if (!ouvintes.size) EVENTOS.forEach(([nome, tratar]) => doc.removeEventListener(nome, tratar, CAPTURA));
      };
    },
  };
}
