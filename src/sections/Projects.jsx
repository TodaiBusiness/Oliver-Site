import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import ProjectModal from '../components/ProjectModal.jsx';
import MockupTag from '../components/MockupTag.jsx';
import ThemedShot from '../components/ThemedShot.jsx';
import PhoneShowcase from '../components/PhoneShowcase.jsx';
import { Link } from 'react-router-dom';
import { projects as staticProjects } from '../data/projects.js';
import { api } from '../api/client.js';
import { pickProjects } from '../utils/publicProjects.js';
import { EVENTS, track } from '../utils/analytics.js';

/**
 * Projetos cadastrados no admin (`GET /api/projects`), com o arquivo estático
 * como reserva enquanto carrega, se a API falhar ou se não houver nenhum
 * projeto público (P-003).
 */
function usePublicProjects() {
  const [picked, setPicked] = useState(() => pickProjects(null, staticProjects));

  useEffect(() => {
    let cancelled = false;
    api
      .get('/projects')
      .then((result) => {
        if (!cancelled) setPicked(pickProjects(result?.projects, staticProjects));
      })
      .catch(() => {
        /* Sem API a home continua com os projetos do arquivo estático. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return picked;
}

export default function Projects() {
  const [active, setActive] = useState(null);
  const { featured: featuredProject, others: otherProjects } = usePublicProjects();

  const open = useCallback((project) => {
    setActive(project);
    track(EVENTS.PROJECT_VIEWED, { project: project.id, origin: 'detalhe' });
  }, []);

  const close = useCallback(() => setActive(null), []);

  return (
    <section
      className="section section--lg projects"
      id="projetos"
      aria-label="Projetos"
    >
      <div className="container">
        {/* ---------- Projeto em destaque ---------- */}
        <div className="featured">
          {featuredProject.showcase ? (
            <div className="featured__media featured__media--show">
              <PhoneShowcase
                tour={featuredProject.showcase.tour}
                desktop={featuredProject.showcase.desktop}
                splash={featuredProject.showcase.splash}
              />
            </div>
          ) : (
            <button
              type="button"
              className="featured__media"
              onClick={() => open(featuredProject)}
              aria-label={`Ver detalhes de ${featuredProject.title}`}
            >
              <ThemedShot base={featuredProject.image} alt={featuredProject.imageAlt} />
              {featuredProject.isMockup ? <MockupTag /> : null}
              <span className="featured__zoom" aria-hidden="true">
                <Icon name="arrowUpRight" size={18} />
              </span>
            </button>
          )}

          <div className="featured__body">
            <span className="featured__flag">
              <span className="featured__flag-dot" aria-hidden="true" />
              Projeto em destaque
            </span>

            <h3 className="featured__title">{featuredProject.title}</h3>
            <p className="featured__tagline">{featuredProject.tagline}</p>

            {featuredProject.perks?.length ? (
              <ul className="featured__perks">
                {featuredProject.perks.map((perk) => (
                  <li key={perk}>
                    <Icon name="check" size={16} />
                    {perk}
                  </li>
                ))}
              </ul>
            ) : null}

            <ul className="featured__tech">
              {featuredProject.technologies.map((tech) => (
                <li key={tech}>{tech}</li>
              ))}
            </ul>

            <div className="featured__actions">
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => open(featuredProject)}
              >
                Ver projeto
              </button>

              {featuredProject.cta ? (
                <Link className="btn btn--ghost btn--sm" to={featuredProject.cta.to}>
                  {featuredProject.cta.label}
                </Link>
              ) : null}

              <span className="featured__status">
                <span className="featured__status-dot" aria-hidden="true" />
                {featuredProject.status}
              </span>
            </div>
          </div>
        </div>

        {/* ---------- Demais projetos ---------- */}
        <ul className="projects__grid">
          {otherProjects.map((project, index) => (
            <li key={project.id}>
              <button
                type="button"
                className="pcard"
                onClick={() => open(project)}
                aria-label={`Ver detalhes de ${project.title}`}
              >
                <span className="pcard__media">
                  <ThemedShot base={project.image} alt={project.imageAlt} />
                  {project.isMockup ? <MockupTag short /> : null}
                </span>

                <span className="pcard__body">
                  <span className="pcard__meta">
                    <span className="pcard__category">{project.category}</span>
                    <span className="pcard__status">{project.status}</span>
                  </span>

                  <span className="pcard__title">{project.title}</span>
                  <span className="pcard__tagline">{project.tagline}</span>

                  <span className="pcard__foot">
                    <span className="pcard__tech">
                      {project.technologies.slice(0, 3).join(', ')}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <ProjectModal project={active} onClose={close} />
    </section>
  );
}
