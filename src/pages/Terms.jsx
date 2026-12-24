import { Link } from 'react-router-dom';
import SiteShell from '../components/SiteShell.jsx';
import { COMPANY_NAME, EMAIL, LEGAL_NAME, WHATSAPP_MESSAGES } from '../data/company.js';
import { createWhatsAppLink, whatsappDisplay, whatsappLinkProps } from '../utils/contact.js';
import { PLAN, formatBRL } from '../../shared/plan.js';

/**
 * Termos de uso do TODAI.
 * Só descreve o que o sistema e o contrato fazem hoje. Versão aprovada pelo dono
 * em 19/10/2026, sem revisão jurídica (decisão dele). Quando CNPJ e endereço
 * existirem, entram na seção 1 a partir de `src/data/company.js`.
 */
export default function Terms() {
  return (
    <SiteShell>
      <article className="legal">
        <h1 className="legal__title">Termos de uso do {PLAN.name}</h1>
        <p className="legal__updated">Versão de 24/12/2026</p>

        <h2>1. Quem oferece o serviço</h2>
        <p>
          O {PLAN.name} é oferecido pela {LEGAL_NAME}. Quando estes termos
          dizem &ldquo;nós&rdquo;, falam da {LEGAL_NAME} ({COMPANY_NAME}); &ldquo;você&rdquo; é
          a pessoa ou a empresa que contrata. Nosso contato está no final desta
          página.
        </p>

        <h2>2. O que você contrata</h2>
        <p>
          Você contrata uma licença de uso, por assinatura mensal ou, quando oferecida, anual, do sistema
          de estoque e ponto de venda para Windows. O software continua sendo
          nosso: a assinatura dá o direito de usá-lo, não de copiá-lo,
          revendê-lo ou desmontá-lo.
        </p>

        <h2>3. Preço e computadores</h2>
        <ul>
          <li>
            Instalação obrigatória, a partir de {formatBRL(PLAN.installPrice)}, paga uma vez e cobrada à parte da
            mensalidade, antes do uso. No teste grátis ela não é cobrada: você mesmo instala, e a cobrança só acontece se
            você continuar depois do teste. O valor varia com o número de computadores e é combinado com você antes.
          </li>
          <li>
            Mensalidade a partir de {formatBRL(PLAN.basePrice)} com {PLAN.includedDevices} computador incluído. O valor
            final depende das funcionalidades contratadas.
          </li>
          <li>{formatBRL(PLAN.extraDevicePrice)} por mês para cada computador adicional, até {PLAN.maxDevices}.</li>
          <li>Acima de {PLAN.maxDevices} computadores o valor é combinado diretamente.</li>
          <li>
            Plano anual, quando oferecido: você paga de uma vez o valor mostrado na tela e usa por 12 meses. A renovação é
            anual, no dia de cobrança escolhido.
          </li>
          <li>
            Adicionais (como pedidos pelo site ou cardápio digital) são opcionais e somam o valor mostrado na tela à
            mensalidade.
          </li>
          <li>O valor cobrado é o calculado no momento da compra, mostrado antes do pagamento.</li>
        </ul>

        <h2>4. Pagamento</h2>
        <p>
          Comprando pelo site, a cobrança é recorrente, mensal ou anual, no
          cartão ou, quando oferecido, no Pix, e é
          processada por uma empresa de pagamentos: o Asaas, quando você
          assina na página Assinar, ou o Mercado Pago, quando compra na página
          Comprar. No Asaas, você digita o cartão no nosso site: os dados passam
          pelos nossos servidores só para chegar ao Asaas e não são gravados por
          nós. No Mercado Pago, o cartão é digitado na página deles e não passa
          por nós. Também é possível combinar o pagamento
          diretamente conosco pelo WhatsApp; nesse caso registramos cada
          pagamento recebido e a licença vale pelo período pago.
        </p>
        <ul>
          <li>
            <strong>Teste grátis:</strong> quando oferecido, exige um cartão cadastrado e vale uma vez por CPF ou CNPJ. Nada
            da assinatura é cobrado no dia da contratação. A data e o valor da primeira cobrança aparecem antes de você
            confirmar, e ela é feita automaticamente no cartão. Se você cancelar antes dessa data, a assinatura não é
            cobrada, nem a instalação.
          </li>
          <li>
            <strong>Pix:</strong> a assinatura começa quando o pagamento é confirmado. Um código não pago dentro do prazo
            mostrado na tela perde a validade e o pedido é encerrado, sem cobrança.
          </li>
          <li>
            <strong>Troca do cartão:</strong> é feita por um link pessoal, com prazo de validade e que serve para uma troca.
            Não repasse esse link. Se houver uma cobrança vencida, ela é feita no cartão novo no momento da troca, uma única
            vez, com o valor mostrado antes de você confirmar.
          </li>
        </ul>

        <h2>5. Ativação e uso</h2>
        <p>
          Depois da confirmação do pagamento, ou do cartão no teste grátis, enviamos por e-mail um código de
          ativação e o link do instalador. O código tem prazo para ser usado,
          informado no e-mail, e vale para a sua empresa: não o compartilhe.
          Cada computador ativado ocupa uma das vagas contratadas. O sistema
          confere a licença pela internet a cada 12 horas e funciona por até{' '}
          {PLAN.offlineDays} dias sem conexão, com a licença em dia.
        </p>

        <h2>6. Se o pagamento não for confirmado</h2>
        <p>
          Quando uma cobrança não é paga, a licença passa por etapas: primeiro
          um período de tolerância, em que o sistema segue funcionando e avisa;
          depois o modo somente leitura, em que você consulta os dados mas não
          registra novas vendas; e, se a situação continuar, a licença é
          cancelada. Em qualquer etapa, regularizar o pagamento restabelece o
          uso.
        </p>

        <h2>7. Cancelamento</h2>
        <p>
          Você pode cancelar quando quiser, pedindo por e-mail ou WhatsApp. Se
          a cobrança for pelo Mercado Pago, também pode cancelar direto na sua
          conta de lá. O cancelamento interrompe as próximas cobranças, e o
          sistema continua liberado até o fim do período já pago, no plano
          mensal e no anual.
        </p>
        <p>
          O valor pago é devolvido por inteiro quando o cancelamento é pedido no
          mesmo dia do pagamento, até as 23h59 (horário de Brasília). Depois
          disso não há devolução dos meses que faltam: você usa o sistema até o
          fim deles. Se um pagamento for devolvido ou contestado no cartão, o período
          correspondente deixa de contar como pago.
        </p>
        <p>
          Essa regra não tira direitos garantidos por lei. Em compras feitas
          fora de loja física, quando a lei do consumidor se aplica ao seu
          caso, você tem o direito de desistir em até 7 dias
          corridos da contratação, com devolução do valor pago.
        </p>

        <h2>8. Os dados da sua loja</h2>
        <p>
          As vendas, o estoque e os cadastros que você registra são seus. Eles
          ficam num banco de dados reservado à sua loja, que pode rodar num
          computador da própria loja ou em servidores que nós mantemos, com
          cópias de segurança periódicas. Usamos esses dados
          apenas para o sistema funcionar e para dar suporte quando você pedir.
          A forma como tratamos dados pessoais está na{' '}
          <Link to="/privacidade">Política de privacidade</Link>.
        </p>

        <h2>9. Obrigações fiscais e responsabilidade</h2>
        <p>
          O sistema é uma ferramenta. As obrigações fiscais e contábeis da sua
          empresa, incluindo conferir a emissão de documentos fiscais, são de
          responsabilidade da própria empresa. Trabalhamos para manter o
          serviço disponível, mas não garantimos funcionamento sem nenhuma
          interrupção, e não respondemos por perdas causadas por uso indevido,
          computador sem manutenção ou falta de internet além do limite
          descrito acima.
        </p>

        <h2>10. Mudanças nestes termos</h2>
        <p>
          Podemos atualizar estes termos. Mudanças que afetem preço ou direitos
          serão avisadas por e-mail com antecedência. A data da versão vigente
          está no topo desta página.
        </p>

        <h2>11. Contato</h2>
        <p>
          E-mail: <a href={`mailto:${EMAIL}`}>{EMAIL}</a>. WhatsApp:{' '}
          <a href={createWhatsAppLink(WHATSAPP_MESSAGES.contact)} {...whatsappLinkProps}>
            {whatsappDisplay}
          </a>
          .
        </p>
      </article>
    </SiteShell>
  );
}
