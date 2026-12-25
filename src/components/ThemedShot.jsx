import useActiveTheme from '../app/useActiveTheme.js';

/**
 * Captura com duas versões, escura e clara. Só a do tema em uso vai para a
 * página, então o visitante não baixa a outra.
 *
 * `base` pode ser o caminho sem tema e sem extensão ('/sistema/painel'), que
 * carrega painel-escuro.webp ou painel-claro.webp, ou um arquivo único
 * ('/projects/erp.svg'), como os projetos cadastrados no admin.
 */
const HAS_EXTENSION = /\.[a-z0-9]{3,4}$/i;

export default function ThemedShot({ base, alt, width = 1366, height = 768, className = '', ...rest }) {
  const theme = useActiveTheme();
  const common = { alt, width, height, loading: 'lazy', decoding: 'async', ...rest };

  if (HAS_EXTENSION.test(base)) {
    return <img src={base} className={className || undefined} {...common} />;
  }

  return <img key={theme} className={`${className} shot-${theme}`.trim()} src={`${base}-${theme}.webp`} {...common} />;
}
