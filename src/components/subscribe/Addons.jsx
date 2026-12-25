import { ADDON_TEXT } from '../../data/product.js';
import { formatBRL } from '../../../shared/plan.js';
import { toggleAddon } from '../../../shared/subscription.js';

/** Adicionais que o servidor vende pelo site, com o preço dele. */
export default function Addons({ addons, selected, onChange, error }) {
  return (
    <fieldset className="sub-day__fieldset">
      <legend className="sub-legend">Adicionais (opcional)</legend>
      <div className="sub-addons">
        {addons.map((addon) => (
          <label key={addon.kind} className={`sub-addon${selected.includes(addon.kind) ? ' is-selected' : ''}`}>
            <input type="checkbox" checked={selected.includes(addon.kind)} onChange={(event) => onChange(toggleAddon(selected, addon.kind, event.target.checked))} />
            <span className="sub-addon__text">
              <strong>{addon.name}</strong>
              {ADDON_TEXT[addon.kind] ? <span>{ADDON_TEXT[addon.kind]}</span> : null}
            </span>
            <span className="sub-addon__price">
              + {formatBRL(addon.monthlyPrice)}
              <span>por mês</span>
            </span>
          </label>
        ))}
      </div>
      {error ? <p className="field__error">{error}</p> : null}
    </fieldset>
  );
}
