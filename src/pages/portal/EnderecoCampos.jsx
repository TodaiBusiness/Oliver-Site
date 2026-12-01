import { useEffect, useRef, useState } from 'react';
import { buscarCep } from '../../api/portal.js';
import { UFS, acharCidade, cepValido, mascaraCep, ufValida } from '../../../shared/endereco.js';
import { Field, describedBy } from './ui.jsx';

/* =========================================================================
   Endereço de entrega em partes: CEP, rua, número, complemento, bairro, UF e cidade.
   -------------------------------------------------------------------------
   · CEP com máscara; com 8 dígitos o servidor do site consulta (ViaCEP, BrasilAPI)
     e preenche rua, bairro, UF e cidade. Falhar nunca trava: a pessoa preenche.
   · UF numa lista das 27; cidade numa lista só das cidades da UF (IBGE), que
     chega por import dinâmico: o cardápio não carrega esse arquivo.
   · `onChange` recebe um atualizador (como o setState do React).
   ========================================================================= */

export const ENDERECO_VAZIO = { cep: '', rua: '', numero: '', complemento: '', bairro: '', uf: '', cidade: '' };

/** Só as partes conhecidas, em texto (endereço salvo antigo pode faltar campos). */
export const partesDe = (e) => ({
  ...ENDERECO_VAZIO,
  ...Object.fromEntries(Object.keys(ENDERECO_VAZIO).map((k) => [k, String(e?.[k] ?? '')])),
  cep: mascaraCep(e?.cep ?? ''),
  uf: ufValida(e?.uf),
});

/** O que falta para o endereço valer (chaves no formato do servidor: "endereco.rua"). */
export function errosEndereco(e) {
  const erros = {};
  if (!cepValido(e?.cep)) erros['endereco.cep'] = e?.cep?.trim() ? 'O CEP tem 8 números.' : 'Informe o CEP.';
  if (!e?.rua?.trim()) erros['endereco.rua'] = 'Informe a rua.';
  if (!e?.numero?.trim()) erros['endereco.numero'] = 'Informe o número ou s/n.';
  if (!e?.bairro?.trim()) erros['endereco.bairro'] = 'Informe o bairro.';
  if (!ufValida(e?.uf)) erros['endereco.uf'] = 'Escolha a UF.';
  else if (!e?.cidade?.trim()) erros['endereco.cidade'] = 'Escolha a cidade.';
  return erros;
}

/* Lista do IBGE: carregada uma vez, na primeira vez que um formulário de endereço aparece. */
let carga = null;
const carregarMunicipios = () => {
  carga ??= import('../../data/municipios-br.json').then((m) => m.default ?? m).catch((error) => {
    carga = null;
    throw error;
  });
  return carga;
};

function useMunicipios() {
  const [estado, setEstado] = useState({ status: 'loading', cidades: null });
  useEffect(() => {
    let vivo = true;
    carregarMunicipios()
      .then((d) => vivo && setEstado({ status: 'ok', cidades: d.cidades }))
      .catch(() => vivo && setEstado({ status: 'erro', cidades: null }));
    return () => {
      vivo = false;
    };
  }, []);
  return estado;
}

const MENSAGEM_CEP = {
  buscando: 'Buscando…',
  naoachado: 'CEP não encontrado. Preencha o endereço.',
  erro: 'Não deu para consultar o CEP agora. Preencha o endereço.',
};

export default function EnderecoCampos({ id, value, onChange, erro = () => undefined, legend = 'Endereço de entrega' }) {
  const municipios = useMunicipios();
  const [cepStatus, setCepStatus] = useState('idle');
  const consultado = useRef(cepValido(value.cep));
  const busca = useRef(null);
  const numeroRef = useRef(null);
  const ruaRef = useRef(null);

  const ids = {
    cep: `${id}-cep`,
    rua: `${id}-rua`,
    numero: `${id}-num`,
    complemento: `${id}-comp`,
    bairro: `${id}-bairro`,
    uf: `${id}-uf`,
    cidade: `${id}-cidade`,
  };
  const listaDaUf = value.uf && municipios.cidades ? (municipios.cidades[value.uf] ?? []) : null;

  /* Cidade vinda de fora (CEP, endereço antigo) com outro acento ou caixa: usa o nome da lista; se não existe na UF, limpa. */
  useEffect(() => {
    if (!listaDaUf || !value.cidade || listaDaUf.includes(value.cidade)) return;
    const certa = acharCidade(listaDaUf, value.cidade) ?? '';
    onChange((v) => (v.uf === value.uf && v.cidade === value.cidade ? { ...v, cidade: certa } : v));
  }, [listaDaUf, value.uf, value.cidade, onChange]);

  useEffect(() => () => busca.current?.abort(), []);

  async function consultar(cep) {
    busca.current?.abort();
    const controller = new AbortController();
    busca.current = controller;
    setCepStatus('buscando');
    try {
      const r = await buscarCep(cep, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!r) {
        setCepStatus('naoachado');
        return;
      }
      let cidade = r.cidade;
      try {
        const d = await carregarMunicipios();
        cidade = acharCidade(d.cidades[r.uf], r.cidade) ?? r.cidade;
      } catch {
        /* Sem a lista: fica o nome do CEP (o campo vira texto). */
      }
      if (controller.signal.aborted) return;
      onChange((v) => {
        const mesmaCidade = v.uf === r.uf && v.cidade === cidade;
        return {
          ...v,
          rua: r.rua || (mesmaCidade ? v.rua : ''),
          bairro: r.bairro || (mesmaCidade ? v.bairro : ''),
          uf: r.uf,
          cidade,
        };
      });
      setCepStatus('ok');
      /* CEP de rua: falta o número. CEP geral da cidade (sem rua): começa pela rua. */
      setTimeout(() => (r.rua ? numeroRef : ruaRef).current?.focus(), 0);
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) return;
      setCepStatus('erro');
    }
  }

  const mudarCep = (e) => {
    const cep = mascaraCep(e.target.value);
    onChange((v) => ({ ...v, cep }));
    const digitos = cepValido(cep);
    if (!digitos) {
      busca.current?.abort();
      consultado.current = null;
      setCepStatus('idle');
      return;
    }
    if (digitos === consultado.current) return;
    consultado.current = digitos;
    consultar(digitos);
  };

  const set = (campo) => (e) => {
    const texto = e.target.value;
    onChange((v) => ({ ...v, [campo]: texto }));
  };

  const mudarUf = (e) => {
    const uf = e.target.value;
    const lista = municipios.cidades?.[uf] ?? null;
    onChange((v) => ({ ...v, uf, cidade: lista ? (acharCidade(lista, v.cidade) ?? '') : v.uf === uf ? v.cidade : '' }));
  };

  const campo = (nome) => {
    const err = erro(`endereco.${nome}`);
    return { error: err, aria: { 'aria-invalid': err ? true : undefined, 'aria-describedby': describedBy(ids[nome], { error: err }) } };
  };
  const c = Object.fromEntries(Object.keys(ids).map((k) => [k, campo(k)]));
  const msgCep = MENSAGEM_CEP[cepStatus] ?? '';

  return (
    <fieldset className="p-fieldset pv-fieldset pv-end">
      <legend className="sr-only">{legend}</legend>
      <div className="pv-end__grid">
        <Field id={ids.cep} label="CEP" error={c.cep.error} className="pv-end__cep">
          <input
            id={ids.cep}
            className="p-input pv-end__cepinput"
            value={value.cep}
            onChange={mudarCep}
            inputMode="numeric"
            autoComplete="postal-code"
            placeholder="00000-000"
            maxLength={9}
            required
            aria-busy={cepStatus === 'buscando' || undefined}
            {...c.cep.aria}
            aria-describedby={[c.cep.aria['aria-describedby'], `${ids.cep}-status`].filter(Boolean).join(' ')}
          />
        </Field>
        <p className={`pv-end__msg pv-end__msg--${cepStatus}`} id={`${ids.cep}-status`} role="status" aria-live="polite">
          {msgCep}
        </p>
        <Field id={ids.rua} label="Rua" error={c.rua.error} className="pv-end__rua">
          <input id={ids.rua} ref={ruaRef} className="p-input" value={value.rua} onChange={set('rua')} autoComplete="address-line1" maxLength={120} required {...c.rua.aria} />
        </Field>
        <Field id={ids.numero} label="Número" error={c.numero.error} className="pv-end__num">
          <input id={ids.numero} ref={numeroRef} className="p-input" value={value.numero} onChange={set('numero')} maxLength={20} required autoComplete="off" {...c.numero.aria} />
        </Field>
        <Field id={ids.complemento} label="Complemento" optional className="pv-end__comp">
          <input id={ids.complemento} className="p-input" value={value.complemento} onChange={set('complemento')} autoComplete="address-line2" maxLength={80} />
        </Field>
        <Field id={ids.bairro} label="Bairro" error={c.bairro.error} className="pv-end__bairro">
          <input id={ids.bairro} className="p-input" value={value.bairro} onChange={set('bairro')} autoComplete="address-level3" maxLength={80} required {...c.bairro.aria} />
        </Field>
        <Field id={ids.uf} label="UF" error={c.uf.error} className="pv-end__uf">
          <select id={ids.uf} className="p-input" value={value.uf} onChange={mudarUf} autoComplete="address-level1" required {...c.uf.aria}>
            <option value="">Escolha</option>
            {UFS.map((u) => (
              <option key={u.sigla} value={u.sigla}>
                {u.sigla} – {u.nome}
              </option>
            ))}
          </select>
        </Field>
        <Field id={ids.cidade} label="Cidade" error={c.cidade.error} className="pv-end__cidade">
          {municipios.status === 'erro' ? (
            <input id={ids.cidade} className="p-input" value={value.cidade} onChange={set('cidade')} autoComplete="address-level2" maxLength={80} required {...c.cidade.aria} />
          ) : (
            <select
              id={ids.cidade}
              className="p-input"
              value={listaDaUf?.includes(value.cidade) ? value.cidade : ''}
              onChange={set('cidade')}
              autoComplete="address-level2"
              required
              disabled={!listaDaUf}
              {...c.cidade.aria}
            >
              <option value="">{!value.uf ? 'Escolha a UF' : listaDaUf ? 'Escolha a cidade' : 'Carregando…'}</option>
              {(listaDaUf ?? []).map((nome) => (
                <option key={nome} value={nome}>
                  {nome}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
    </fieldset>
  );
}
