/* =========================================================================
   Endereço brasileiro: CEP, UF, cidade e a linha de texto do endereço.
   -------------------------------------------------------------------------
   Usado pela tela (máscara, cidade da UF, linha para mostrar) e pelo
   servidor (linha enviada à API como `entrega.endereco`). A lista de
   cidades do IBGE NÃO fica aqui: ela é grande e só o formulário de
   endereço a carrega (src/data/municipios-br.json, import dinâmico).
   ========================================================================= */

/** As 27 unidades da federação (sigla e nome), em ordem de sigla. */
export const UFS = [
  ['AC', 'Acre'],
  ['AL', 'Alagoas'],
  ['AM', 'Amazonas'],
  ['AP', 'Amapá'],
  ['BA', 'Bahia'],
  ['CE', 'Ceará'],
  ['DF', 'Distrito Federal'],
  ['ES', 'Espírito Santo'],
  ['GO', 'Goiás'],
  ['MA', 'Maranhão'],
  ['MG', 'Minas Gerais'],
  ['MS', 'Mato Grosso do Sul'],
  ['MT', 'Mato Grosso'],
  ['PA', 'Pará'],
  ['PB', 'Paraíba'],
  ['PE', 'Pernambuco'],
  ['PI', 'Piauí'],
  ['PR', 'Paraná'],
  ['RJ', 'Rio de Janeiro'],
  ['RN', 'Rio Grande do Norte'],
  ['RO', 'Rondônia'],
  ['RR', 'Roraima'],
  ['RS', 'Rio Grande do Sul'],
  ['SC', 'Santa Catarina'],
  ['SE', 'Sergipe'],
  ['SP', 'São Paulo'],
  ['TO', 'Tocantins'],
].map(([sigla, nome]) => ({ sigla, nome }));

const SIGLAS = new Set(UFS.map((u) => u.sigla));

/** Sigla válida ("sp" → "SP"), ou texto vazio. */
export function ufValida(value) {
  const uf = String(value ?? '').trim().toUpperCase();
  return SIGLAS.has(uf) ? uf : '';
}

const digitos = (value) => String(value ?? '').replace(/\D/g, '');

/** Máscara do CEP enquanto digita: "01001000" → "01001-000". */
export function mascaraCep(value) {
  const d = digitos(value).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

/** Os 8 dígitos do CEP, ou null. */
export function cepValido(value) {
  const d = digitos(value);
  return d.length === 8 ? d : null;
}

/** Nome para comparar: sem acento, sem diferença de maiúscula, apóstrofo e espaços normalizados. */
export function normalizarNome(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’‘`´]/g, "'")
    .replace(/[\s-]+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * A cidade da lista que corresponde a `nome` (exata, ou só com diferença de acento e de maiúscula),
 * ou null. "SAO PAULO", "sao paulo" e "São Paulo" acham "São Paulo".
 */
export function acharCidade(lista, nome) {
  if (!Array.isArray(lista) || !nome) return null;
  const alvo = String(nome).trim();
  if (lista.includes(alvo)) return alvo;
  const chave = normalizarNome(alvo);
  return lista.find((c) => normalizarNome(c) === chave) ?? null;
}

const limpo = (value) => String(value ?? '').trim();

/**
 * Endereço em uma linha, no formato que a loja lê:
 * "Rua das Flores, 120 - apto 3, Centro, São Paulo - SP, 01001-000".
 * Partes vazias saem sem deixar vírgula sobrando (endereços antigos não têm CEP nem UF).
 */
export function comporEndereco(partes) {
  if (!partes || typeof partes !== 'object') return typeof partes === 'string' ? partes.trim() : '';
  const rua = limpo(partes.rua);
  const numero = limpo(partes.numero);
  const complemento = limpo(partes.complemento);
  const cidade = limpo(partes.cidade);
  const uf = limpo(partes.uf).toUpperCase();
  const cep = cepValido(partes.cep);
  const logradouro = [[rua, numero].filter(Boolean).join(', '), complemento].filter(Boolean).join(' - ');
  const municipio = [cidade, uf].filter(Boolean).join(' - ');
  return [logradouro, limpo(partes.bairro), municipio, cep ? mascaraCep(cep) : ''].filter(Boolean).join(', ');
}

/** Tem tudo o que o formulário novo pede: CEP, rua, número, bairro, UF e cidade. */
export function enderecoInteiro(e) {
  return Boolean(e && cepValido(e.cep) && limpo(e.rua) && limpo(e.numero) && limpo(e.bairro) && ufValida(e.uf) && limpo(e.cidade));
}

/** As partes do endereço, na ordem do formulário (é também o formato que o servidor e a API leem). */
export const PARTES_ENDERECO = ['cep', 'rua', 'numero', 'complemento', 'bairro', 'cidade', 'uf'];

/** Só as partes conhecidas, em texto aparado (o servidor limpa de novo: CEP só com números, UF em maiúscula). */
export const partesDoEndereco = (e) => Object.fromEntries(PARTES_ENDERECO.map((k) => [k, limpo(e?.[k])]));

/** Alguma parte preenchida? (UF e cidade contam: o CEP as preenche sozinho.) */
export const enderecoIniciado = (e) => PARTES_ENDERECO.some((k) => limpo(e?.[k]));

/**
 * O que falta para o endereço valer, com chaves no formato do servidor ("endereco.rua") e mensagens
 * que dizem o que fazer. Pede o mesmo que o finalizar: CEP, rua, número, bairro, UF e cidade.
 */
export function errosEndereco(e) {
  const erros = {};
  if (!cepValido(e?.cep)) erros['endereco.cep'] = limpo(e?.cep) ? 'O CEP tem 8 números.' : 'Informe o CEP.';
  if (!limpo(e?.rua)) erros['endereco.rua'] = 'Informe a rua.';
  if (!limpo(e?.numero)) erros['endereco.numero'] = 'Informe o número ou s/n.';
  if (!limpo(e?.bairro)) erros['endereco.bairro'] = 'Informe o bairro.';
  if (!ufValida(e?.uf)) erros['endereco.uf'] = 'Escolha a UF.';
  else if (!limpo(e?.cidade)) erros['endereco.cidade'] = 'Escolha a cidade.';
  return erros;
}
