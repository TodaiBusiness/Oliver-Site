import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import ThemedShot from './ThemedShot.jsx';

/**
 * Celular em 3D com o tour pelas telas reais do app, conversando com o PDV
 * no computador (CSS 3D + motion, sem biblioteca de 3D).
 *
 * 1. Abertura (uma vez, quando a seção aparece): o computador toca o vídeo de
 *    abertura do PDV e o celular mostra a tela de abertura do app.
 * 2. Tour: um toque aparece onde a pessoa tocaria e a próxima tela entra.
 * 3. No passo `desktop.syncStep` ("Enviar à cozinha") um pulso sai do celular
 *    e o pedido aparece na coluna Recebido da Cozinha do PDV, como no produto.
 *
 * - Desktop: o celular inclina seguindo o ponteiro.
 * - Celular (sem hover): sem inclinação.
 * - "Reduzir movimento": sem abertura, sem tour automático e sem pulso; só os
 *   botões trocam a tela.
 * - Fora da tela ou com a aba escondida o tour pausa.
 */
const STEP_MS = 3400;
const TAP_LEAD_MS = 900;
const INTRO_MS = 2600;
const DEPTH = [2, 4, 6, 8, 10, 12];

export default function PhoneShowcase({ tour, desktop, splash, compact = false }) {
  const reduce = useReducedMotion();
  const rootRef = useRef(null);
  const phoneRef = useRef(null);
  const deskRef = useRef(null);
  const [index, setIndex] = useState(0);
  const [tapping, setTapping] = useState(false);
  const [visible, setVisible] = useState(false);
  const [holdUntil, setHoldUntil] = useState(0);
  const [canTilt, setCanTilt] = useState(false);
  const [intro, setIntro] = useState('waiting'); // waiting → playing → done
  const [packet, setPacket] = useState(null);

  const step = tour[index];
  const syncIndex = desktop ? tour.findIndex((s) => s.id === desktop.syncStep) : -1;
  const delivered = syncIndex >= 0 && index > syncIndex;
  const introDone = intro === 'done' || reduce || !(desktop || splash);
  const groups = [...new Set(tour.map((s) => s.group))].map((group) => ({
    group,
    first: tour.findIndex((s) => s.group === group),
  }));

  /* Só anima quando a seção está na tela. */
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.35,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia?.('(hover: hover) and (pointer: fine)');
    const sync = () => setCanTilt(Boolean(mq?.matches));
    sync();
    mq?.addEventListener?.('change', sync);
    return () => mq?.removeEventListener?.('change', sync);
  }, []);

  /* Abertura: roda uma vez, na primeira vez que a seção aparece. */
  useEffect(() => {
    if (introDone || intro !== 'waiting' || !visible) return undefined;
    setIntro('playing');
    return undefined;
  }, [introDone, intro, visible]);

  useEffect(() => {
    if (intro !== 'playing') return undefined;
    const t = setTimeout(() => setIntro('done'), INTRO_MS);
    return () => clearTimeout(t);
  }, [intro]);

  /* Tour automático: mostra o toque e então avança. */
  useEffect(() => {
    if (reduce || !visible || !introDone) return undefined;
    const wait = Math.max(0, holdUntil - Date.now());
    const timers = [];
    const start = setTimeout(() => {
      if (document.hidden) return;
      if (tour[index].tap) {
        timers.push(setTimeout(() => setTapping(true), STEP_MS - TAP_LEAD_MS));
      }
      timers.push(
        setTimeout(() => {
          setTapping(false);
          setIndex((i) => (i + 1) % tour.length);
        }, STEP_MS)
      );
    }, wait);
    return () => {
      clearTimeout(start);
      timers.forEach(clearTimeout);
    };
  }, [index, visible, reduce, holdUntil, tour, introDone]);

  /* Pulso de dados: do ponto tocado no celular até a coluna Recebido do PDV. */
  useEffect(() => {
    if (!tapping || index !== syncIndex || !phoneRef.current || !deskRef.current) {
      return undefined;
    }
    const stage = rootRef.current.getBoundingClientRect();
    const p = phoneRef.current.getBoundingClientRect();
    const d = deskRef.current.getBoundingClientRect();
    const [tx, ty] = tour[index].tap;
    const from = {
      x: p.left - stage.left + (p.width * tx) / 100,
      y: p.top - stage.top + (p.height * ty) / 100,
    };
    const to = {
      x: d.left - stage.left + d.width * 0.31,
      y: d.top - stage.top + d.height * 0.34,
    };
    const t = setTimeout(() => setPacket({ from, to, key: Date.now() }), 250);
    return () => clearTimeout(t);
  }, [tapping, index, syncIndex, tour]);

  useEffect(() => {
    if (index !== syncIndex) setPacket(null);
  }, [index, syncIndex]);

  const jump = useCallback((i) => {
    setTapping(false);
    setIntro('done');
    setIndex(i);
    /* Quem escolheu uma tela tem tempo para olhar antes do tour seguir. */
    setHoldUntil(Date.now() + 6000);
  }, []);

  /* Inclinação 3D seguindo o ponteiro, com mola. */
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const spring = { stiffness: 120, damping: 18, mass: 0.6 };
  const rotY = useSpring(useTransform(px, [-0.5, 0.5], [-26, -6]), spring);
  const rotX = useSpring(useTransform(py, [-0.5, 0.5], [10, -4]), spring);
  const tilt = canTilt && !reduce;

  const onMove = (event) => {
    if (!tilt) return;
    const r = event.currentTarget.getBoundingClientRect();
    px.set((event.clientX - r.left) / r.width - 0.5);
    py.set((event.clientY - r.top) / r.height - 0.5);
  };
  const onLeave = () => {
    px.set(0);
    py.set(0);
  };

  const showSplash = !introDone;
  const ticket = desktop?.ticket;

  return (
    <div ref={rootRef} className={`phone-show${compact ? ' phone-show--compact' : ''}`}>
      <div className="phone-show__stage" onPointerMove={onMove} onPointerLeave={onLeave}>
        {desktop ? (
          <div className="desk" aria-hidden="true">
            <div className="desk__screen" ref={deskRef}>
              <ThemedShot base={desktop.shot} alt="" width={1092} height={614} />

              {delivered && ticket ? (
                <motion.div
                  className="desk__ticket"
                  initial={reduce ? false : { opacity: 0, y: -8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                >
                  <span className="desk__ticket-head">
                    <strong>{ticket.title}</strong>
                    <span>agora</span>
                  </span>
                  <span className="desk__ticket-sub">{ticket.subtitle}</span>
                  <span className="desk__ticket-item">{ticket.item}</span>
                  <span className="desk__ticket-note">{ticket.note}</span>
                </motion.div>
              ) : null}
              {delivered ? <span className="desk__count">1</span> : null}

              <AnimatePresence>
                {showSplash ? (
                  <motion.div
                    className="desk__splash"
                    initial={false}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.35 }}
                  >
                    {intro === 'playing' ? (
                      <video
                        muted
                        playsInline
                        autoPlay
                        poster={`${desktop.splash}.webp`}
                        ref={(v) => {
                          if (v) v.playbackRate = 1.6;
                        }}
                      >
                        <source src={`${desktop.splash}.webm`} type="video/webm" />
                        <source src={`${desktop.splash}.mp4`} type="video/mp4" />
                      </video>
                    ) : null}
                    <span className="desk__splash-status">Conectando ao banco...</span>
                    <span className="desk__splash-bar" />
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
            <span className="desk__neck" />
            <span className="desk__foot" />
          </div>
        ) : null}

        <motion.div
          className="phone"
          style={tilt ? { rotateY: rotY, rotateX: rotX } : undefined}
        >
          {/* Camadas atrás da tela formam a espessura do aparelho. */}
          {DEPTH.map((z) => (
            <span
              key={z}
              className="phone__layer"
              style={{ transform: `translateZ(${-z}px)` }}
              aria-hidden="true"
            />
          ))}
          <span className="phone__btn phone__btn--a" aria-hidden="true" />
          <span className="phone__btn phone__btn--b" aria-hidden="true" />
          <div className="phone__screen" ref={phoneRef}>
            <span className="phone__status" aria-hidden="true">
              9:41
              <span className="phone__status-icons">
                <i />
                <i />
              </span>
            </span>
            <AnimatePresence initial={false} mode="popLayout">
              {showSplash && splash ? (
                <motion.div
                  key="splash"
                  className="phone__shot phone__shot--splash"
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35 }}
                >
                  <ThemedShot
                    base={splash}
                    alt="Tela de abertura do app TODAI Equipe"
                    width={540}
                    height={1169}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key={step.id}
                  className="phone__shot"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, x: '18%' }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, x: '-12%' }}
                  transition={{ duration: reduce ? 0.15 : 0.45, ease: [0.22, 1, 0.36, 1] }}
                >
                  <ThemedShot
                    base={step.shot}
                    alt={`${step.label}: ${step.caption}`}
                    width={540}
                    height={1099}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {step.tap && tapping ? (
              <span
                className="phone__tap"
                style={{ left: `${step.tap[0]}%`, top: `${step.tap[1]}%` }}
                aria-hidden="true"
              />
            ) : null}
            <span className="phone__island" aria-hidden="true" />
          </div>
          <span className="phone__glare" aria-hidden="true" />
        </motion.div>

        {packet ? (
          <span
            key={packet.key}
            className="phone-show__packet"
            style={{
              left: packet.from.x,
              top: packet.from.y,
              '--dx': `${packet.to.x - packet.from.x}px`,
              '--dy': `${packet.to.y - packet.from.y}px`,
            }}
            aria-hidden="true"
          />
        ) : null}
      </div>

      <p className="phone-show__caption" aria-live="polite">
        {showSplash ? (
          <>
            <strong>Abrindo.</strong> O PDV no computador e o app no celular entram juntos.
          </>
        ) : (
          <>
            <strong>{step.label}.</strong> {step.caption}
          </>
        )}
      </p>

      <div className="phone-show__chips" role="group" aria-label="Ver uma tela do app">
        {groups.map(({ group, first }) => (
          <button
            key={group}
            type="button"
            className="phone-show__chip"
            aria-pressed={!showSplash && group === step.group}
            onClick={() => jump(first)}
          >
            {group}
          </button>
        ))}
      </div>
    </div>
  );
}
