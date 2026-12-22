import { useSyncExternalStore } from 'react';
import { criarCapsLock } from '../utils/capsLock.js';

const capsLock = typeof window === 'undefined' ? null : criarCapsLock(window);
const semAssinatura = () => () => {};

/** "Caps Lock ligado" embaixo do campo de senha `campo` (o id dele), só no computador e só enquanto ele tem o foco. */
export default function AvisoCapsLock({ campo }) {
  const visivel = useSyncExternalStore(
    capsLock?.assinar ?? semAssinatura,
    () => capsLock?.campoComAviso() === campo,
    () => false,
  );
  if (!visivel) return null;
  return (
    <p className="aviso-caps" role="status">
      <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
        <path d="M8 1l7 7h-4v3H5V8H1zM5 13h6v2H5z" />
      </svg>
      Caps Lock ligado
    </p>
  );
}
