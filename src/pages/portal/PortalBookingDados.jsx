import { Link } from 'react-router-dom';
import { horaDoLembrete } from '../../../shared/agendaLembrete.js';
import { usePortal } from './PortalContext.jsx';
import { Field, Notice, describedBy } from './ui.jsx';
import { brl, duracaoEmTexto, mascaraTelefone, mesmoPet, partesBrasilia, quandoEmTexto, servicoPorPorte, telefoneValido } from './format.js';

const PORTES = [
  ['P', 'Pequeno', 'até 10 kg'],
  ['M', 'Médio', '10 a 25 kg'],
  ['G', 'Grande', 'acima de 25 kg'],
];
const ESPECIES = ['Cão', 'Gato', 'Outro'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* ================================================================ porte */

export function PortePicker({ value, onChange, error }) {
  return (
    <fieldset className="p-fieldset p-fieldset--flat" aria-describedby={error ? 'ag-porte-error' : undefined}>
      <legend className="p-legend">Porte do pet</legend>
      <div className="p-grid3">
        {PORTES.map(([id, nome, dica]) => (
          <label key={id} className="p-choice p-choice--compact">
            <input type="radio" name="ag-porte" checked={value === id} onChange={() => onChange(id)} />
            <span>
              <strong>{nome}</strong>
              <small>{dica}</small>
            </span>
          </label>
        ))}
      </div>
      {error ? (
        <p className="p-field__error" id="ag-porte-error">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Quem volta escolhe o pet que já trouxe em vez de digitar tudo de novo. */
export function PetsSalvos({ pets, atual, onEscolher, onOutro }) {
  if (!pets.length) return null;
  const escolhido = pets.findIndex((p) => mesmoPet(p, atual));
  return (
    <fieldset className="p-fieldset p-fieldset--flat">
      <legend className="p-legend">Para qual pet?</legend>
      <div className="p-grid3">
        {pets.map((p, i) => (
          <label key={`${p.nome}|${p.especie}`} className="p-choice p-choice--compact">
            <input type="radio" name="ag-pet" checked={i === escolhido} onChange={() => onEscolher(p)} />
            <span>
              <strong>{p.nome}</strong>
              <small>{[p.especie, PORTES.find(([k]) => k === p.porte)?.[1].toLowerCase()].filter(Boolean).join(', ')}</small>
            </span>
          </label>
        ))}
        <label className="p-choice p-choice--compact">
          <input type="radio" name="ag-pet" checked={escolhido < 0} onChange={onOutro} />
          <span>
            <strong>Outro pet</strong>
          </span>
        </label>
      </div>
    </fieldset>
  );
}

/** Erros por campo, com os mesmos nomes que o servidor usa. */
export function validaDados({ pedePet, pet, porte, pedeContato, semCadastro, contato }) {
  const e = {};
  if (pedePet && !pet.nome.trim()) e['pet.nome'] = 'Informe o nome do pet.';
  if (pedePet && !porte) e['pet.porte'] = 'Escolha o porte do pet.';
  if (pedeContato && contato.nome.trim().length < 2) e.nome = 'Informe o seu nome.';
  if (pedeContato && !telefoneValido(contato.telefone)) e.telefone = 'Informe o WhatsApp com DDD.';
  if (semCadastro && contato.email.trim() && !EMAIL.test(contato.email.trim())) e.emailContato = 'Confira o e-mail ou deixe em branco.';
  return e;
}

/** Último passo: o que foi escolhido, o pet (se houver) e em nome de quem fica o horário. */
export default function PassoDados({ resumo, regras, lojaFechada, pet, quemMarca, observacao, setObservacao, erros, onSubmit }) {
  const { path } = usePortal();
  const { escolhidos, porte, quem, papel, slot, total, duracao } = resumo;
  const q = quemMarca;
  const fe = (nome) => erros[nome];
  /* Se o profissional tem valor próprio, a soma da tabela não bate com o total da API: aí só o total certo aparece. */
  const linhas = escolhidos.map((sv) => ({ sv, v: servicoPorPorte(sv, porte) }));
  const linhasBatem = Math.abs(linhas.reduce((s, l) => s + (l.v.preco ?? 0), 0) - total) < 0.005;
  const temLembrete = horaDoLembrete(partesBrasilia(slot?.inicio)?.ms) !== null;
  const voltarPara = { from: path('agendar?passo=dados') };

  return (
    <form id="ag-dados" className="pv-dados" onSubmit={onSubmit} noValidate>
      <dl className="p-facts p-facts--card">
        <div>
          <dt>Quando</dt>
          <dd>
            <strong>{quandoEmTexto(slot?.inicio)}</strong>
          </dd>
        </div>
        {quem ? (
          <div>
            <dt>{papel}</dt>
            <dd>{quem}</dd>
          </div>
        ) : null}
        <div>
          <dt>{escolhidos.length > 1 ? 'Serviços' : 'Serviço'}</dt>
          <dd>
            <ul className="p-list p-list--tight">
              {linhas.map(({ sv, v }) => (
                <li key={sv.id}>
                  {sv.nome}
                  {linhasBatem && linhas.length > 1 ? `, ${brl(v.preco)}` : ''}
                </li>
              ))}
            </ul>
          </dd>
        </div>
        <div>
          <dt>Total</dt>
          <dd>
            <strong>{brl(total)}</strong>
            {duracao ? `, cerca de ${duracaoEmTexto(duracao)}` : ''}. Você paga na loja.
          </dd>
        </div>
      </dl>

      {pet ? (
        <fieldset className="p-fieldset p-fieldset--flat">
          <legend className="pv-h3">Sobre o seu pet</legend>
          <PetsSalvos pets={pet.salvos} atual={pet.dados} onEscolher={pet.escolher} onOutro={pet.outro} />
          <Field id="pet-nome" label="Nome do pet" error={fe('pet.nome')}>
            <input id="pet-nome" className="p-input" value={pet.dados.nome} maxLength={60} autoComplete="off" aria-invalid={!!fe('pet.nome') || undefined} aria-describedby={describedBy('pet-nome', { error: fe('pet.nome') })} onChange={(e) => pet.set((d) => ({ ...d, nome: e.target.value }))} />
          </Field>
          <div className="p-grid2">
            <Field id="pet-especie" label="Espécie">
              <select id="pet-especie" className="p-input" value={pet.dados.especie} onChange={(e) => pet.set((d) => ({ ...d, especie: e.target.value }))}>
                {(ESPECIES.includes(pet.dados.especie) ? ESPECIES : [...ESPECIES, pet.dados.especie]).map((e) => (
                  <option key={e}>{e}</option>
                ))}
              </select>
            </Field>
            <Field id="pet-raca" label="Raça" optional>
              <input id="pet-raca" className="p-input" value={pet.dados.raca} maxLength={60} autoComplete="off" onChange={(e) => pet.set((d) => ({ ...d, raca: e.target.value }))} />
            </Field>
          </div>
          {pet.escolhePorte ? (
            <PortePicker value={pet.porte} onChange={pet.setPorte} error={fe('pet.porte')} />
          ) : (
            <p className="p-muted p-small">Porte {PORTES.find(([k]) => k === pet.porte)?.[1]?.toLowerCase()}, escolhido junto com o horário.</p>
          )}
        </fieldset>
      ) : null}

      <section className="pv-dados__quem" aria-labelledby="ag-quem">
        <h3 className="pv-h3" id="ag-quem">
          Em nome de quem?
        </h3>
        {q.carregando ? <p className="p-muted">Verificando a sua conta…</p> : null}

        {!q.carregando && q.pedeConta ? (
          <>
            <p className="p-muted">Esta loja pede uma conta para agendar. Suas escolhas ficam guardadas enquanto você entra.</p>
            <p className="p-muted">
              Ainda não tem?{' '}
              <Link className="p-link" to={path('cadastro')} state={voltarPara} onClick={q.guardar}>
                Criar conta
              </Link>
            </p>
          </>
        ) : null}

        {q.conta && !q.pedeContato ? (
          <p className="pv-dados__conta">
            <strong>{q.conta.nome}</strong>
            {q.conta.telefone ? <span>{mascaraTelefone(String(q.conta.telefone).replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''))}</span> : null}
            {q.conta.email ? <span>{q.conta.email}</span> : null}
            {q.trocar ? (
              <button type="button" className="p-linkbtn" onClick={q.trocar}>
                Marcar para outra pessoa
              </button>
            ) : null}
          </p>
        ) : null}

        {!q.carregando && q.pedeContato ? (
          <>
            <p className="p-muted">
              {q.desistir ? 'Os horários marcados com o nome anterior deixam de aparecer neste aparelho.' : 'Sem senha e sem cadastro. A loja usa o seu WhatsApp para falar sobre o horário.'}
            </p>
            <div className="p-grid2">
              <Field id="ag-nome" label="Seu nome" error={fe('nome')}>
                <input id="ag-nome" className="p-input" value={q.contato.nome} maxLength={120} autoComplete="name" aria-invalid={!!fe('nome') || undefined} aria-describedby={describedBy('ag-nome', { error: fe('nome') })} onChange={(e) => q.setContato((c) => ({ ...c, nome: e.target.value }))} />
              </Field>
              <Field id="ag-tel" label="WhatsApp com DDD" error={fe('telefone')}>
                <input id="ag-tel" className="p-input" type="tel" inputMode="tel" value={q.contato.telefone} autoComplete="tel" placeholder="(11) 98888-7777" aria-invalid={!!fe('telefone') || undefined} aria-describedby={describedBy('ag-tel', { error: fe('telefone') })} onChange={(e) => q.setContato((c) => ({ ...c, telefone: mascaraTelefone(e.target.value) }))} />
              </Field>
            </div>
          </>
        ) : null}

        {!q.carregando && q.semCadastro && q.avisaPorEmail ? (
          <Field
            id="ag-email"
            label="E-mail"
            optional
            error={fe('emailContato')}
            hint={temLembrete ? 'Para receber a confirmação e um lembrete um dia antes.' : 'Para receber a confirmação.'}
          >
            <input id="ag-email" className="p-input" type="email" inputMode="email" autoCapitalize="none" value={q.contato.email} maxLength={160} autoComplete="email" aria-invalid={!!fe('emailContato') || undefined} aria-describedby={describedBy('ag-email', { error: fe('emailContato'), hint: true })} onChange={(e) => q.setContato((c) => ({ ...c, email: e.target.value }))} />
          </Field>
        ) : null}

        {!q.carregando && q.pedeContato ? (
          <p className="p-muted p-small">
            {q.desistir ? (
              <button type="button" className="p-linkbtn" onClick={q.desistir}>
                Continuar como {q.conta?.nome}
              </button>
            ) : (
              <>
                Já tem conta?{' '}
                <Link className="p-link" to={path('entrar')} state={voltarPara} onClick={q.guardar}>
                  Entrar
                </Link>
                .
              </>
            )}{' '}
            Ao agendar, você aceita a{' '}
            <a className="p-link" href="/privacidade" target="_blank" rel="noopener noreferrer">
              política de privacidade
            </a>
            .
          </p>
        ) : null}
      </section>

      {q.pedeConta ? null : (
        <>
          <Field id="ag-obs" label="Recado para a loja" optional error={fe('observacao')}>
            <textarea id="ag-obs" className="p-input p-textarea" rows={2} maxLength={500} value={observacao} onChange={(e) => setObservacao(e.target.value)} aria-describedby={describedBy('ag-obs', { error: fe('observacao') })} />
          </Field>
          <Notice tone="info" icon="clock">
            {regras.confirmacaoAuto ? 'O horário já sai confirmado.' : `O horário fica reservado para você até a loja confirmar${lojaFechada ? ', assim que ela abrir' : ''}.`}
            {q.semCadastro || !q.avisaPorEmail ? '' : ` Avisamos no seu e-mail${temLembrete ? ' e mandamos um lembrete um dia antes' : ''}.`}
            {Number.isFinite(regras.prazoCancelarMin) && regras.prazoCancelarMin > 0 ? ` Dá para remarcar ou cancelar até ${duracaoEmTexto(regras.prazoCancelarMin)} antes.` : ''}
          </Notice>
        </>
      )}
    </form>
  );
}
