import Hero from '../sections/Hero.jsx';
import SystemBento from '../sections/SystemBento.jsx';
import PorRamo from '../sections/PorRamo.jsx';
import Depoimentos from '../sections/Depoimentos.jsx';
import Pricing from '../sections/Pricing.jsx';
import CustomWork from '../sections/CustomWork.jsx';
import FinalCta from '../sections/FinalCta.jsx';

/** Início: os dois caminhos (loja e projeto), o sistema com o app, os ramos, o preço, o sob medida e o convite. */
export default function Home() {
  return (
    <>
      <Hero />
      <SystemBento />
      <PorRamo />
      <Depoimentos />
      <Pricing />
      <CustomWork />
      <FinalCta
        origin="home"
        title="Loja ou projeto: conte o que você precisa."
        text="Respondemos pelo canal que você preferir e você só segue se fizer sentido."
        showSystem
      />
    </>
  );
}
