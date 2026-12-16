import { createHash, randomBytes } from 'node:crypto';
import { addDays, localDateTime } from '../lib/dates.js';
import { AppError, notFound } from '../lib/errors.js';
import { findHabits, findPatterns, summarizeMoments } from './insights.js';
import { buildReport } from './reports.js';
import { USER_COLUMNS } from './users.js';

const FAMILY_DAYS = 7;
const MAX_LINKS = 10;
const MAX_QUESTIONS = 20;
const hash = (token) => createHash('sha256').update(token).digest();

const LINK_COLUMNS = `id, kind, label, period_from AS "from", period_to AS "to", include_notes AS "includeNotes",
  expires_at AS "expiresAt", view_count AS "viewCount", last_viewed_at AS "lastViewedAt"`;

export function createVisitService(pool, now, { readings, experiments, medications }) {
  const todayOf = (user) => localDateTime(user.timezone, now()).date;

  async function listQuestions(userId) {
    const { rows } = await pool.query('SELECT id, text FROM questions WHERE user_id = $1 ORDER BY created_at, id', [userId]);
    return rows;
  }

  // Only what a reader needs to understand the figures: never the email address or account details.
  const patientOf = ({ fullName, unit, targetLow, targetHigh }) => ({ fullName, unit, targetLow, targetHigh });

  async function reportFor(user, { from, to }, { includeNotes }) {
    const period = { from, to };
    const rows = await readings.listRange(user.id, period);
    return buildReport('range', period, includeNotes ? rows : rows.map((row) => ({ ...row, notes: null })), user);
  }

  /** Everything worth discussing at an appointment. */
  async function buildDoctorSummary(user, period, { includeNotes }) {
    const [report, allExperiments, medicines, questions] = await Promise.all([
      reportFor(user, period, { includeNotes }),
      experiments.list(user),
      medications.summarize(user, period),
      listQuestions(user.id),
    ]);
    const byContext = summarizeMoments(report.readings, user);
    return {
      kind: 'doctor',
      patient: patientOf(user),
      report,
      byContext,
      patterns: findPatterns(byContext, report.summary),
      habits: findHabits(report.readings),
      experiments: allExperiments
        .filter(({ conclusion }) => conclusion)
        .map(({ id, title, conditionA, conditionB, a, b, conclusion }) => ({ id, title, conditionA, conditionB, a, b, conclusion })),
      medications: medicines,
      questions,
    };
  }

  /** The last week at a glance, without notes, medicines, experiments or questions. */
  async function buildFamilySummary(user) {
    const today = todayOf(user);
    const report = await reportFor(user, { from: addDays(today, 1 - FAMILY_DAYS), to: today }, { includeNotes: false });
    return {
      kind: 'family',
      patient: patientOf(user),
      today,
      report: { ...report, readings: report.readings.map((reading) => ({ ...reading, tags: [] })) },
    };
  }

  return {
    preview(user, days) {
      const today = todayOf(user);
      return buildDoctorSummary(user, { from: addDays(today, 1 - days), to: today }, { includeNotes: true });
    },

    listQuestions,
    async addQuestion(userId, text) {
      const { rows } = await pool.query(
        `INSERT INTO questions (user_id, text)
         SELECT $1, $2 WHERE (SELECT count(*) FROM questions WHERE user_id = $1) < ${MAX_QUESTIONS} RETURNING id, text`,
        [userId, text],
      );
      if (!rows[0]) throw new AppError(409, 'TOO_MANY_QUESTIONS', `You can keep up to ${MAX_QUESTIONS} questions.`);
      return rows[0];
    },
    async removeQuestion(userId, id) {
      const { rowCount } = await pool.query('DELETE FROM questions WHERE id = $1 AND user_id = $2', [id, userId]);
      if (!rowCount) throw notFound('Question not found.');
    },

    async listLinks(userId) {
      const { rows } = await pool.query(
        `SELECT ${LINK_COLUMNS} FROM share_links WHERE user_id = $1 AND expires_at > $2 ORDER BY created_at DESC`,
        [userId, now()],
      );
      return rows;
    },

    /** Returns the token as well. It cannot be shown again, because only its hash is stored. */
    async createLink(user, { kind, label, days, expiresInDays, includeNotes = false }) {
      const token = randomBytes(24).toString('base64url');
      const today = todayOf(user);
      const period = kind === 'doctor' ? [addDays(today, 1 - days), today] : [null, null];
      const expiresAt = new Date(now().getTime() + expiresInDays * 86_400_000);
      const { rows } = await pool.query(
        `INSERT INTO share_links (user_id, token_hash, kind, label, period_from, period_to, include_notes, expires_at)
         SELECT $1, $2, $3, $4, $5, $6, $7, $8
          WHERE (SELECT count(*) FROM share_links WHERE user_id = $1 AND expires_at > $9) < ${MAX_LINKS}
         RETURNING ${LINK_COLUMNS}`,
        [user.id, hash(token), kind, label, ...period, includeNotes, expiresAt, now()],
      );
      if (!rows[0]) throw new AppError(409, 'TOO_MANY_LINKS', `You can have up to ${MAX_LINKS} links. Stop sharing one first.`);
      return { link: rows[0], token };
    },

    async removeLink(userId, id) {
      const { rowCount } = await pool.query('DELETE FROM share_links WHERE id = $1 AND user_id = $2', [id, userId]);
      if (!rowCount) throw notFound('Link not found.');
    },

    /** What the holder of a link may see. Wrong, expired and revoked links all look the same. */
    async open(token) {
      const { rows } = await pool.query(
        `UPDATE share_links SET view_count = view_count + 1, last_viewed_at = $2
          WHERE token_hash = $1 AND expires_at > $2 RETURNING user_id AS "userId", ${LINK_COLUMNS}`,
        [hash(token), now()],
      );
      const link = rows[0];
      if (!link) throw notFound('This link has expired or is no longer shared.');
      const { rows: users } = await pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [link.userId]);
      const summary = link.kind === 'doctor' ? await buildDoctorSummary(users[0], link, link) : await buildFamilySummary(users[0]);
      return { ...summary, expiresAt: link.expiresAt };
    },
  };
}
