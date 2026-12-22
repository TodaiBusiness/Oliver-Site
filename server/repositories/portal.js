/* =========================================================================
   Repositório do portal da loja: contas, sessões e recuperações de senha.
   Toda consulta leva `store_slug`: a mesma pessoa pode ter conta em duas lojas
   e cada uma é independente (e-mail único POR LOJA). A sessão guarda o hash do
   token, nunca o token.
   ========================================================================= */

export function portalRepository(db) {
  return {
    /* ------------------------------------------------------------ contas */
    async createAccount({
      id,
      slug,
      name,
      email,
      phone,
      document = null,
      businessName = null,
      address = {},
      passwordHash,
      consentAt,
    }) {
      const now = Date.now();
      await db.execute(
        `INSERT INTO portal_accounts
           (id, store_slug, name, email, phone, document, business_name, address,
            password_hash, consent_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, slug, name, email, phone, document, businessName, JSON.stringify(address), passwordHash, consentAt, now, now]
      );
    },

    async findByEmail(slug, email) {
      return db.queryOne('SELECT * FROM portal_accounts WHERE store_slug = ? AND email = ?', [slug, email]);
    },

    async findById(slug, id) {
      return db.queryOne('SELECT * FROM portal_accounts WHERE store_slug = ? AND id = ?', [slug, id]);
    },

    async updatePasswordHash(slug, id, passwordHash) {
      await db.execute(
        'UPDATE portal_accounts SET password_hash = ?, updated_at = ? WHERE store_slug = ? AND id = ?',
        [passwordHash, Date.now(), slug, id]
      );
    },

    async updateProfile(slug, id, { name, phone, address }) {
      await db.execute(
        'UPDATE portal_accounts SET name = ?, phone = ?, address = ?, updated_at = ? WHERE store_slug = ? AND id = ?',
        [name, phone, JSON.stringify(address ?? {}), Date.now(), slug, id]
      );
    },

    /** Endereços salvos (lista JSON já validada pelo serviço). */
    async updateAddresses(slug, id, addresses) {
      await db.execute(
        'UPDATE portal_accounts SET addresses = ?, updated_at = ? WHERE store_slug = ? AND id = ?',
        [JSON.stringify(addresses ?? []), Date.now(), slug, id]
      );
    },

    /** Conta de convidado que cria senha: ganha e-mail e senha (o id, que a API conhece, continua o mesmo). */
    async updateCredentials(slug, id, { email, passwordHash }) {
      const { affectedRows } = await db.execute(
        'UPDATE portal_accounts SET email = ?, password_hash = ?, updated_at = ? WHERE store_slug = ? AND id = ?',
        [email, passwordHash, Date.now(), slug, id]
      );
      return affectedRows === 1;
    },

    async deleteAccount(slug, id) {
      await db.execute('DELETE FROM portal_accounts WHERE store_slug = ? AND id = ?', [slug, id]);
    },

    /* ----------------------------------------------------------- sessões */
    async createSession({ id, slug, accountId, expiresAt, ip = null, userAgent = null, remember = false }) {
      const now = Date.now();
      await db.execute(
        `INSERT INTO portal_sessions (id, store_slug, account_id, expires_at, created_at, last_seen_at, ip, user_agent, remember)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, slug, accountId, expiresAt, now, now, ip, userAgent, remember ? 1 : 0]
      );
    },

    /** A sessão só vale na loja em que nasceu: `store_slug` das DUAS tabelas confere. */
    async findValidSession(id, slug, now = Date.now()) {
      return db.queryOne(
        `SELECT s.id AS session_id, s.expires_at, s.last_seen_at, s.remember,
                a.id AS account_id, a.name, a.email, a.phone, a.document,
                a.business_name, a.address, a.addresses
           FROM portal_sessions s
           JOIN portal_accounts a ON a.id = s.account_id AND a.store_slug = s.store_slug
          WHERE s.id = ? AND s.store_slug = ? AND s.expires_at > ?`,
        [id, slug, now]
      );
    },

    /** Marca o uso; com `expiresAt`, a sessão lembrada ganha mais prazo (renovada a cada uso). */
    async touchSession(id, now = Date.now(), expiresAt = null) {
      if (expiresAt) {
        await db.execute('UPDATE portal_sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?', [now, expiresAt, id]);
      } else {
        await db.execute('UPDATE portal_sessions SET last_seen_at = ? WHERE id = ?', [now, id]);
      }
    },

    async deleteSession(id) {
      await db.execute('DELETE FROM portal_sessions WHERE id = ?', [id]);
    },

    async deleteSessionsForAccount(slug, accountId) {
      const { affectedRows } = await db.execute(
        'DELETE FROM portal_sessions WHERE store_slug = ? AND account_id = ?',
        [slug, accountId]
      );
      return affectedRows;
    },

    async deleteExpiredSessions(now = Date.now(), idleBefore = 0) {
      const { affectedRows } = await db.execute(
        /* Sessão lembrada não cai por inatividade curta: só pelo prazo (que cada uso renova). */
        'DELETE FROM portal_sessions WHERE expires_at <= ? OR (remember = 0 AND last_seen_at <= ?)',
        [now, idleBefore]
      );
      return affectedRows;
    },

    /* ------------------------------------------------------- recuperação */
    /** Invalida os anteriores da conta e grava o novo. */
    async replaceReset({ id, slug, accountId, expiresAt }) {
      await db.transaction(async (tx) => {
        await tx.execute('DELETE FROM portal_resets WHERE store_slug = ? AND account_id = ?', [slug, accountId]);
        await tx.execute(
          'INSERT INTO portal_resets (id, store_slug, account_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
          [id, slug, accountId, expiresAt, Date.now()]
        );
      });
    },

    async findValidReset(id, slug, now = Date.now()) {
      return db.queryOne(
        'SELECT id, account_id FROM portal_resets WHERE id = ? AND store_slug = ? AND used_at IS NULL AND expires_at > ?',
        [id, slug, now]
      );
    },

    /** Uso único: só quem marcar primeiro recebe `true`. */
    async consumeReset(id, slug, now = Date.now()) {
      const { affectedRows } = await db.execute(
        'UPDATE portal_resets SET used_at = ? WHERE id = ? AND store_slug = ? AND used_at IS NULL AND expires_at > ?',
        [now, id, slug, now]
      );
      return affectedRows === 1;
    },

    async deleteResetsForAccount(slug, accountId) {
      await db.execute('DELETE FROM portal_resets WHERE store_slug = ? AND account_id = ?', [slug, accountId]);
    },

    async deleteExpiredResets(now = Date.now()) {
      const { affectedRows } = await db.execute(
        'DELETE FROM portal_resets WHERE expires_at <= ? OR used_at IS NOT NULL',
        [now]
      );
      return affectedRows;
    },

    /* ------------------------------------------- agendamentos (avisos) */
    /** Grava ou atualiza. Sem e-mail novo, mantém o que a pessoa já tinha deixado; o lembrete recomeça do zero. */
    async saveBooking({ slug, id, accountId, phone, contactEmail = null, requestKey = null, startAt, remindAt = null, now = Date.now() }) {
      await db.execute(
        `INSERT INTO portal_bookings
           (store_slug, booking_id, account_id, phone, contact_email, request_key, start_at, remind_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (store_slug, booking_id) DO UPDATE SET
           contact_email = COALESCE(portal_bookings.contact_email, excluded.contact_email),
           start_at = excluded.start_at, remind_at = excluded.remind_at,
           closed_at = NULL, claimed_at = NULL, attempts = 0, updated_at = excluded.updated_at`,
        [slug, id, accountId, phone, contactEmail, requestKey, startAt, remindAt, now, now]
      );
    },

    /** O agendamento que este mesmo envio já criou (a resposta se perdeu e a pessoa tocou de novo). */
    async findBookingByRequest(slug, accountId, requestKey) {
      return db.queryOne('SELECT * FROM portal_bookings WHERE store_slug = ? AND account_id = ? AND request_key = ?', [slug, accountId, requestKey]);
    },

    /** Recusado ou cancelado: não conta mais no limite nem recebe lembrete. */
    async closeBooking(slug, id, accountId, now = Date.now()) {
      await db.execute(
        'UPDATE portal_bookings SET closed_at = ?, remind_at = NULL, updated_at = ? WHERE store_slug = ? AND booking_id = ? AND account_id = ?',
        [now, now, slug, id, accountId]
      );
    },

    /** Só da própria conta: o id sozinho não abre o agendamento de outra pessoa. */
    async findBooking(slug, id, accountId) {
      return db.queryOne('SELECT * FROM portal_bookings WHERE store_slug = ? AND booking_id = ? AND account_id = ?', [slug, id, accountId]);
    },

    async deleteBooking(slug, id, accountId) {
      await db.execute('DELETE FROM portal_bookings WHERE store_slug = ? AND booking_id = ? AND account_id = ?', [slug, id, accountId]);
    },

    /** Horários em aberto marcados sem cadastro com este WhatsApp. */
    async countOpenGuestBookings(slug, phone, guestPrefix, now = Date.now()) {
      const row = await db.queryOne(
        `SELECT COUNT(*) AS n FROM portal_bookings
          WHERE store_slug = ? AND phone = ? AND start_at > ? AND closed_at IS NULL AND account_id LIKE ?`,
        [slug, phone, now, `${guestPrefix}%`]
      );
      return Number(row?.n ?? 0);
    },

    /** Lembretes na hora de sair (os reservados por outra rodada só voltam depois de `retryBefore`). */
    async dueReminders({ now, retryBefore, attemptsMax, limit = 50 }) {
      return db.query(
        `SELECT b.*, a.name, a.email
           FROM portal_bookings b
           JOIN portal_accounts a ON a.id = b.account_id AND a.store_slug = b.store_slug
          WHERE b.remind_at <= ? AND b.start_at > ? AND b.attempts < ?
            AND (b.claimed_at IS NULL OR b.claimed_at <= ?)
          ORDER BY b.remind_at
          LIMIT ?`,
        [now, now, attemptsMax, retryBefore, limit]
      );
    },

    /** Reserva antes de enviar: duas rodadas ao mesmo tempo não mandam o mesmo lembrete. */
    async claimReminder(slug, id, { now, retryBefore }) {
      const { affectedRows } = await db.execute(
        `UPDATE portal_bookings SET claimed_at = ?, attempts = attempts + 1
          WHERE store_slug = ? AND booking_id = ? AND remind_at <= ? AND (claimed_at IS NULL OR claimed_at <= ?)`,
        [now, slug, id, now, retryBefore]
      );
      return affectedRows === 1;
    },

    /** Encerra o lembrete desta reserva (se o horário mudou no meio, `claimed_at` é outro e nada se perde). */
    async finishReminder(slug, id, claimedAt) {
      await db.execute(
        'UPDATE portal_bookings SET remind_at = NULL, claimed_at = NULL WHERE store_slug = ? AND booking_id = ? AND claimed_at = ?',
        [slug, id, claimedAt]
      );
    },

    async deleteBookingsBefore(before) {
      const { affectedRows } = await db.execute('DELETE FROM portal_bookings WHERE start_at <= ?', [before]);
      return affectedRows;
    },
  };
}
