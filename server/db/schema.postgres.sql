-- ===========================================================================
-- TODAI — schema PostgreSQL 14+
-- ---------------------------------------------------------------------------
-- Convenções (as mesmas do SQLite, para o SQL dos repositórios não mudar):
--  · Datas em BIGINT (epoch em milissegundos). Sem fuso horário, sem conversão
--    implícita, e o mesmo SQL vale para os dois bancos.
--  · Sinalizadores (featured, is_public, is_read, is_mockup) ficam em SMALLINT
--    0/1, e não em BOOLEAN: os repositórios comparam com `= 1` e `= 0`, o que o
--    Postgres recusaria contra uma coluna booleana.
--  · Toda chave estrangeira é declarada, com ON DELETE explícito.
--  · Índices criados para os filtros realmente usados (evita varredura).
--
-- Este arquivo é aplicado por `npm run db:migrate` e pode ser colado no SQL
-- cliente SQL: tudo é IF NOT EXISTS, então rodar de novo não apaga nada.
-- ===========================================================================

CREATE TABLE IF NOT EXISTS users (
  id            BIGSERIAL     NOT NULL,
  name          VARCHAR(120)  NOT NULL,
  company       VARCHAR(120)  NULL,
  email         VARCHAR(190)  NOT NULL,
  phone         VARCHAR(30)   NULL,
  password_hash VARCHAR(255)  NOT NULL,
  role          VARCHAR(10)   NOT NULL DEFAULT 'CLIENT',
  created_at    BIGINT        NOT NULL,
  updated_at    BIGINT        NOT NULL,
  CONSTRAINT pk_users        PRIMARY KEY (id),
  CONSTRAINT uq_users_email  UNIQUE (email),
  CONSTRAINT ck_users_role   CHECK (role IN ('CLIENT','ADMIN'))
);

CREATE TABLE IF NOT EXISTS projects (
  id           BIGSERIAL     NOT NULL,
  title        VARCHAR(160)  NOT NULL,
  slug         VARCHAR(160)  NOT NULL,
  tagline      VARCHAR(255)  NULL,
  description  TEXT          NULL,
  problem      TEXT          NULL,
  solution     TEXT          NULL,
  features     TEXT          NULL,  -- JSON serializado
  technologies TEXT          NULL,  -- JSON serializado
  category     VARCHAR(80)   NULL,
  image        VARCHAR(500)  NULL,
  link         VARCHAR(500)  NULL,
  status       VARCHAR(40)   NOT NULL DEFAULT 'RASCUNHO',
  featured     SMALLINT      NOT NULL DEFAULT 0,
  is_mockup    SMALLINT      NOT NULL DEFAULT 1,
  is_public    SMALLINT      NOT NULL DEFAULT 1,
  created_at   BIGINT        NOT NULL,
  updated_at   BIGINT        NOT NULL,
  CONSTRAINT pk_projects          PRIMARY KEY (id),
  CONSTRAINT uq_projects_slug     UNIQUE (slug),
  CONSTRAINT ck_projects_featured CHECK (featured  IN (0,1)),
  CONSTRAINT ck_projects_mockup   CHECK (is_mockup IN (0,1)),
  CONSTRAINT ck_projects_public   CHECK (is_public IN (0,1))
);

CREATE INDEX IF NOT EXISTS ix_projects_public ON projects (is_public, featured);

-- Ordem manual dos projetos (nulo = automática).
ALTER TABLE projects ADD COLUMN IF NOT EXISTS sort_order INTEGER NULL;

-- Imagem do projeto enviada pelo Panel (uma por projeto); `version` entra no endereço.
CREATE TABLE IF NOT EXISTS project_images (
  project_id BIGINT      NOT NULL,
  version    VARCHAR(16) NOT NULL,
  mime       VARCHAR(40) NOT NULL,
  size       INTEGER     NOT NULL,
  content    BYTEA       NOT NULL,
  created_at BIGINT      NOT NULL,
  CONSTRAINT pk_project_images PRIMARY KEY (project_id),
  CONSTRAINT fk_project_images_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

-- Vínculo cliente ↔ projeto (um projeto pode atender mais de um contato).
CREATE TABLE IF NOT EXISTS client_projects (
  user_id    BIGINT NOT NULL,
  project_id BIGINT NOT NULL,
  created_at BIGINT NOT NULL,
  CONSTRAINT pk_client_projects PRIMARY KEY (user_id, project_id),
  CONSTRAINT fk_cp_user    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
  CONSTRAINT fk_cp_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_client_projects_project ON client_projects (project_id);

CREATE TABLE IF NOT EXISTS project_requests (
  id          BIGSERIAL    NOT NULL,
  user_id     BIGINT       NOT NULL,
  type        VARCHAR(60)  NOT NULL,
  description TEXT         NOT NULL,
  budget      VARCHAR(60)  NULL,
  deadline    VARCHAR(60)  NULL,
  status      VARCHAR(40)  NOT NULL DEFAULT 'NOVO',
  created_at  BIGINT       NOT NULL,
  updated_at  BIGINT       NOT NULL,
  CONSTRAINT pk_project_requests PRIMARY KEY (id),
  CONSTRAINT fk_requests_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_requests_user   ON project_requests (user_id, created_at);
CREATE INDEX IF NOT EXISTS ix_requests_status ON project_requests (status, created_at);

CREATE TABLE IF NOT EXISTS messages (
  id         BIGSERIAL NOT NULL,
  request_id BIGINT    NOT NULL,
  author_id  BIGINT    NOT NULL,
  body       TEXT      NOT NULL,
  is_read    SMALLINT  NOT NULL DEFAULT 0,
  created_at BIGINT    NOT NULL,
  CONSTRAINT pk_messages PRIMARY KEY (id),
  CONSTRAINT ck_messages_read CHECK (is_read IN (0,1)),
  CONSTRAINT fk_messages_request FOREIGN KEY (request_id) REFERENCES project_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_messages_author  FOREIGN KEY (author_id)  REFERENCES users(id)            ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_messages_request ON messages (request_id, created_at);

-- Respostas enviadas pelo Panel: quem respondeu (guid e nome do administrador no
-- Panel). author_id aponta para o usuário de sistema abaixo.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS author_external_id   VARCHAR(64) NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS author_external_name VARCHAR(80) NULL;

ALTER TABLE messages ADD COLUMN IF NOT EXISTS client_message_id    VARCHAR(64) NULL;

-- Aviso por e-mail quando a equipe responde (1 = recebe; o cliente desliga em Conta > Segurança).
ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_email SMALLINT NOT NULL DEFAULT 1;

-- Aprovação de cliente novo: PENDING (aguarda o admin), ACTIVE, REJECTED. Contas
-- existentes ficam ACTIVE pelo DEFAULT.
ALTER TABLE users ADD COLUMN IF NOT EXISTS status        VARCHAR(10)  NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE users ADD COLUMN IF NOT EXISTS decided_at    BIGINT       NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS decided_by    VARCHAR(80)  NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS decision_note VARCHAR(300) NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_users_status') THEN
    ALTER TABLE users ADD CONSTRAINT ck_users_status CHECK (status IN ('PENDING','ACTIVE','REJECTED'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS ix_users_status ON users (status, role);

CREATE INDEX IF NOT EXISTS ix_messages_unread ON messages (is_read, request_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_messages_client_id
  ON messages (request_id, author_external_id, client_message_id)
  WHERE client_message_id IS NOT NULL;

-- Arquivar conversa (Panel) e marca de mudança do feed /api/service/conversations/changes.
ALTER TABLE project_requests ADD COLUMN IF NOT EXISTS archived_at       BIGINT NULL;
ALTER TABLE project_requests ADD COLUMN IF NOT EXISTS panel_changed_at  BIGINT NULL;
CREATE INDEX IF NOT EXISTS ix_messages_created       ON messages (created_at);
CREATE INDEX IF NOT EXISTS ix_requests_panel_changed ON project_requests (panel_changed_at);
CREATE INDEX IF NOT EXISTS ix_requests_updated       ON project_requests (updated_at);

-- Usuário de sistema "TODAI Atendimento": assina as mensagens do Panel. O hash é
-- inválido de propósito (não é scrypt): nenhuma senha confere, login impossível.
INSERT INTO users (name, company, email, phone, password_hash, role, created_at, updated_at)
VALUES ('TODAI Atendimento', 'TODAI', 'atendimento@sistema.todai.invalid', NULL, '!login-desativado', 'ADMIN',
        (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT, (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT)
ON CONFLICT (email) DO NOTHING;

-- `id` guarda o HASH do token de sessão, nunca o token cru.
-- VARCHAR e não CHAR: no Postgres o CHAR completa com espaços à direita.
CREATE TABLE IF NOT EXISTS sessions (
  id         VARCHAR(64) NOT NULL,
  user_id    BIGINT      NOT NULL,
  expires_at BIGINT      NOT NULL,
  created_at BIGINT      NOT NULL,
  CONSTRAINT pk_sessions PRIMARY KEY (id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Colunas de inatividade e origem (bancos criados antes desta versão).
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen_at BIGINT       NULL;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip           VARCHAR(64)  NULL;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent   VARCHAR(255) NULL;

CREATE INDEX IF NOT EXISTS ix_sessions_user    ON sessions (user_id);
CREATE INDEX IF NOT EXISTS ix_sessions_expires ON sessions (expires_at);

-- Controle de força bruta no login.
CREATE TABLE IF NOT EXISTS login_attempts (
  id         BIGSERIAL    NOT NULL,
  email      VARCHAR(190) NOT NULL,
  created_at BIGINT       NOT NULL,
  CONSTRAINT pk_login_attempts PRIMARY KEY (id)
);

-- Bloqueio por (e-mail + IP).
ALTER TABLE login_attempts ADD COLUMN IF NOT EXISTS ip VARCHAR(64) NULL;

CREATE INDEX IF NOT EXISTS ix_attempts_email ON login_attempts (email, created_at);

-- Trilha de auditoria. NUNCA guarda senha nem token.
CREATE TABLE IF NOT EXISTS audit_logs (
  id            BIGSERIAL   NOT NULL,
  user_id       BIGINT      NULL,
  action        VARCHAR(60) NOT NULL,
  resource_type VARCHAR(40) NULL,
  resource_id   VARCHAR(60) NULL,
  details       TEXT        NULL,
  created_at    BIGINT      NOT NULL,
  CONSTRAINT pk_audit_logs PRIMARY KEY (id),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip         VARCHAR(64)  NULL;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_agent VARCHAR(255) NULL;

CREATE INDEX IF NOT EXISTS ix_audit_user   ON audit_logs (user_id, created_at);
CREATE INDEX IF NOT EXISTS ix_audit_action ON audit_logs (action, created_at);

-- Imagens enviadas no chat. Ficam no banco para o projeto rodar sem disco
-- (serverless) e sem depender de storage externo. `mime` guarda o tipo REAL
-- detectado pelos bytes, nunca o declarado pelo navegador.
CREATE TABLE IF NOT EXISTS attachments (
  id         BIGSERIAL    NOT NULL,
  message_id BIGINT       NOT NULL,
  filename   VARCHAR(120) NOT NULL,
  mime       VARCHAR(40)  NOT NULL,
  size       INTEGER      NOT NULL,
  content    BYTEA        NOT NULL,
  created_at BIGINT       NOT NULL,
  CONSTRAINT pk_attachments PRIMARY KEY (id),
  CONSTRAINT ck_attachments_size CHECK (size >= 0),
  CONSTRAINT fk_attachments_message FOREIGN KEY (message_id)
    REFERENCES messages(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_attachments_message ON attachments (message_id);

-- Visitas do site, agregadas por dia e por recorte (país, cidade, origem,
-- campanha, aparelho, página). Sem IP e sem identificador de pessoa.
CREATE TABLE IF NOT EXISTS site_visit_stats (
  stat_day TEXT    NOT NULL,
  dim      TEXT    NOT NULL,
  label    TEXT    NOT NULL,
  visits   INTEGER NOT NULL DEFAULT 0,
  visitors INTEGER NOT NULL DEFAULT 0,
  sessions INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (stat_day, dim, label)
);

-- Cotas por usuário (contagem de mensagens por autor e janela de tempo).
CREATE INDEX IF NOT EXISTS ix_messages_author ON messages (author_id, created_at);

-- Segundo fator (TOTP) dos administradores. O segredo fica CIFRADO
-- (AES-256-GCM, chave derivada de SESSION_SECRET). `last_step` é o último
-- passo de 30 s aceito: impede reaproveitar o mesmo código (replay).
CREATE TABLE IF NOT EXISTS user_totp (
  user_id    BIGINT        NOT NULL,
  secret_enc VARCHAR(255)  NOT NULL,
  enabled    SMALLINT      NOT NULL DEFAULT 0,
  last_step  BIGINT        NOT NULL DEFAULT 0,
  created_at BIGINT        NOT NULL,
  enabled_at BIGINT        NULL,
  CONSTRAINT pk_user_totp PRIMARY KEY (user_id),
  CONSTRAINT fk_user_totp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT ck_user_totp_enabled CHECK (enabled IN (0,1))
);

-- Códigos de recuperação: só o HMAC fica no banco; cada um vale uma vez.
CREATE TABLE IF NOT EXISTS recovery_codes (
  id         BIGSERIAL   NOT NULL,
  user_id    BIGINT      NOT NULL,
  code_hash  VARCHAR(64) NOT NULL,
  used_at    BIGINT      NULL,
  created_at BIGINT      NOT NULL,
  CONSTRAINT pk_recovery_codes PRIMARY KEY (id),
  CONSTRAINT fk_recovery_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_recovery_user ON recovery_codes (user_id, code_hash);

-- Desafio do login em dois passos: criado depois da senha correta, vale uma
-- vez só e por pouco tempo. Só o hash do token fica aqui.
CREATE TABLE IF NOT EXISTS login_challenges (
  id         VARCHAR(64) NOT NULL,
  user_id    BIGINT      NOT NULL,
  attempts   INTEGER     NOT NULL DEFAULT 0,
  expires_at BIGINT      NOT NULL,
  created_at BIGINT      NOT NULL,
  CONSTRAINT pk_login_challenges PRIMARY KEY (id),
  CONSTRAINT fk_challenges_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_challenges_user ON login_challenges (user_id);

-- Recuperação de senha por e-mail: só o SHA-256 do token fica aqui; vale uma
-- vez e por pouco tempo.
CREATE TABLE IF NOT EXISTS password_resets (
  id         VARCHAR(64) NOT NULL,
  user_id    BIGINT      NOT NULL,
  expires_at BIGINT      NOT NULL,
  used_at    BIGINT      NULL,
  created_at BIGINT      NOT NULL,
  CONSTRAINT pk_password_resets PRIMARY KEY (id),
  CONSTRAINT fk_resets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_resets_user ON password_resets (user_id);

-- Modelos de resposta rápida da equipe (Panel): compartilhados, texto puro.
CREATE TABLE IF NOT EXISTS reply_templates (
  id              BIGSERIAL    NOT NULL,
  title           VARCHAR(60)  NOT NULL,
  body            TEXT         NOT NULL,
  updated_at      BIGINT       NOT NULL,
  updated_by_name VARCHAR(80)  NOT NULL,
  CONSTRAINT pk_reply_templates PRIMARY KEY (id)
);

-- ===========================================================================
-- Portal de pedidos da loja (/l/:slug). Contas, sessões e recuperações do
-- PORTAL são tabelas próprias e todas carregam a loja (store_slug): a conta de
-- uma loja não existe em outra, e nada daqui se mistura com `users`/`sessions`
-- (clientes e admin do site). O que é da loja (preço, pedido, aprovação) fica
-- na API; aqui só ficam identidade e senha.
-- ===========================================================================
CREATE TABLE IF NOT EXISTS portal_accounts (
  id            VARCHAR(64)  NOT NULL,
  store_slug    VARCHAR(40)  NOT NULL,
  name          VARCHAR(120) NOT NULL,
  email         VARCHAR(190) NOT NULL,
  phone         VARCHAR(30)  NOT NULL,
  document      VARCHAR(20)  NULL,
  business_name VARCHAR(120) NULL,
  address       TEXT         NOT NULL DEFAULT '{}',
  password_hash TEXT         NOT NULL,
  consent_at    BIGINT       NOT NULL,
  created_at    BIGINT       NOT NULL,
  updated_at    BIGINT       NOT NULL,
  CONSTRAINT pk_portal_accounts PRIMARY KEY (id),
  CONSTRAINT ux_portal_accounts_email UNIQUE (store_slug, email)
);

CREATE TABLE IF NOT EXISTS portal_sessions (
  id           VARCHAR(64) NOT NULL,
  store_slug   VARCHAR(40) NOT NULL,
  account_id   VARCHAR(64) NOT NULL,
  expires_at   BIGINT      NOT NULL,
  created_at   BIGINT      NOT NULL,
  last_seen_at BIGINT      NOT NULL,
  ip           VARCHAR(64) NULL,
  user_agent   VARCHAR(300) NULL,
  CONSTRAINT pk_portal_sessions PRIMARY KEY (id),
  CONSTRAINT fk_portal_sessions_account FOREIGN KEY (account_id) REFERENCES portal_accounts(id) ON DELETE CASCADE
);

/* Portal v2: endereços salvos da conta (lista JSON) e sessão "continuar conectado" (60 dias, renovada a cada uso). */
ALTER TABLE portal_accounts ADD COLUMN IF NOT EXISTS addresses TEXT NOT NULL DEFAULT '[]';
ALTER TABLE portal_sessions ADD COLUMN IF NOT EXISTS remember SMALLINT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS ix_portal_sessions_account ON portal_sessions (account_id);
CREATE INDEX IF NOT EXISTS ix_portal_sessions_expires ON portal_sessions (expires_at);

CREATE TABLE IF NOT EXISTS portal_resets (
  id         VARCHAR(64) NOT NULL,
  store_slug VARCHAR(40) NOT NULL,
  account_id VARCHAR(64) NOT NULL,
  expires_at BIGINT      NOT NULL,
  used_at    BIGINT      NULL,
  created_at BIGINT      NOT NULL,
  CONSTRAINT pk_portal_resets PRIMARY KEY (id),
  CONSTRAINT fk_portal_resets_account FOREIGN KEY (account_id) REFERENCES portal_accounts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_portal_resets_account ON portal_resets (account_id);

/* Agendamentos feitos pelo site: só o que o site precisa para avisar (o agendamento em si fica na API).
   `contact_email` é o e-mail que quem marcou sem cadastro deixou para ESTE horário; `remind_at` é a hora
   do lembrete (nulo = sem lembrete ou já enviado); `request_key` reconhece o mesmo envio repetido;
   `closed_at` = recusado ou cancelado pela loja (não conta mais). A linha some um dia depois do horário. */
CREATE TABLE IF NOT EXISTS portal_bookings (
  store_slug    VARCHAR(40)  NOT NULL,
  booking_id    VARCHAR(64)  NOT NULL,
  account_id    VARCHAR(64)  NOT NULL,
  phone         VARCHAR(20)  NOT NULL,
  contact_email VARCHAR(190) NULL,
  request_key   VARCHAR(80)  NULL,
  start_at      BIGINT       NOT NULL,
  closed_at     BIGINT       NULL,
  remind_at     BIGINT       NULL,
  claimed_at    BIGINT       NULL,
  attempts      INTEGER      NOT NULL DEFAULT 0,
  created_at    BIGINT       NOT NULL,
  updated_at    BIGINT       NOT NULL,
  CONSTRAINT pk_portal_bookings PRIMARY KEY (store_slug, booking_id),
  CONSTRAINT fk_portal_bookings_account FOREIGN KEY (account_id) REFERENCES portal_accounts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_portal_bookings_remind ON portal_bookings (remind_at);
CREATE INDEX IF NOT EXISTS ix_portal_bookings_phone ON portal_bookings (store_slug, phone);
CREATE INDEX IF NOT EXISTS ix_portal_bookings_account ON portal_bookings (account_id);
