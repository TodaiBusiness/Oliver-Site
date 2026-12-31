/* Amostra de cor ao lado do nome ("Preto", "Azul marinho"). Sai do próprio nome que a loja escreveu: não há nada para cadastrar. */

const norm = (s) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/* Nomes compostos vêm antes na busca: "azul marinho" não pode cair em "azul". */
const CORES = {
  'azul marinho': '#1b2a4a', 'azul claro': '#9cc7ea', 'azul bebe': '#b9dcf4', 'azul royal': '#2347b8', 'azul petroleo': '#0f4c5c', 'azul turquesa': '#2ab7b0',
  'verde claro': '#9ed8a0', 'verde escuro': '#14532d', 'verde agua': '#9fe0d0', 'verde militar': '#4b5320', 'verde limao': '#b5e61d', 'verde musgo': '#5a6238',
  'cinza claro': '#d1d5db', 'cinza escuro': '#4b5563', 'cinza chumbo': '#3f444b', 'rosa claro': '#f8cfdc', 'rosa bebe': '#f8cfdc', 'rosa pink': '#e6397f', 'rosa choque': '#e6397f',
  'marrom claro': '#a9805b', 'marrom escuro': '#4a2f1d', 'amarelo claro': '#fbeea0', 'vermelho escuro': '#8b1a1a', 'off white': '#f5f1e6', 'off-white': '#f5f1e6',
  preto: '#111111', preta: '#111111', branco: '#ffffff', branca: '#ffffff', cinza: '#9ca3af', grafite: '#3d4148', chumbo: '#3f444b', prata: '#c0c4c9', dourado: '#c9a227', dourada: '#c9a227',
  azul: '#2563eb', marinho: '#1b2a4a', turquesa: '#2ab7b0', verde: '#2e9e4f', oliva: '#6b7234', vermelho: '#d3222a', vermelha: '#d3222a', vinho: '#6b1528', bordo: '#6b1528', marsala: '#8a3b3f',
  rosa: '#f08bb0', pink: '#e6397f', fucsia: '#d6247e', salmao: '#f59a83', coral: '#fb7061', laranja: '#f47b20', terracota: '#b9573a', amarelo: '#f5cf2e', amarela: '#f5cf2e', mostarda: '#cf9a1f',
  roxo: '#6d3bb5', roxa: '#6d3bb5', lilas: '#c4a6e3', lavanda: '#c9bdeb', violeta: '#7b46c4', marrom: '#6f4528', cafe: '#4a2f1d', chocolate: '#4a2a1a', caramelo: '#b5733a', bege: '#e0cfb0',
  areia: '#d8c5a0', creme: '#f6ecd2', nude: '#e3bfa6', caqui: '#a89a6a', cobre: '#b06a3b',
};

/** "Cor", "Cor da armação", "Tonalidade"... e não "Corte" nem "Tamanho". */
export const ehAtributoDeCor = (nome) => /^(cor|cores|tom|tonalidade|nuance)\b/.test(norm(nome));

/** A cor do nome, ou nulo se não dá para saber. Duas cores juntas ("Preto e branco") não viram uma só. */
export function corDoNome(valor) {
  const nome = norm(valor);
  if (/[/+&]| e | com /.test(nome)) return null;
  if (CORES[nome]) return CORES[nome];
  const palavras = nome.split(/\s+/);
  return CORES[palavras.slice(0, 2).join(' ')] ?? CORES[palavras[0]] ?? null;
}

/** O que mostrar ao lado de cada valor: a cor do nome ou, se o nome não diz ("Tom 02"), a foto daquela opção. Nulo = só o texto. */
export function amostraDe(atributo, valor, fotoDoValor) {
  if (!ehAtributoDeCor(atributo)) return null;
  const cor = corDoNome(valor);
  if (cor) return { cor };
  const foto = fotoDoValor?.();
  return foto ? { foto } : null;
}
