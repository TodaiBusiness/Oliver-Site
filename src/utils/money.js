import { formatBRL } from '../../shared/plan.js';

/** Preço para vitrine: sem centavos quando o valor é redondo (R$ 550), com centavos quando não é (R$ 49,90). */
export function reais(value) {
  if (!Number.isInteger(value)) return formatBRL(value);
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(value);
}
