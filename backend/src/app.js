import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { forbidden, notFound, unauthenticated } from './lib/errors.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createLimiters, requireAppHeader } from './middleware/security.js';
import { accountRoutes } from './routes/account.js';
import { authRoutes } from './routes/auth.js';
import { doctorRoutes, myDoctorRoutes } from './routes/doctor.js';
import { experimentRoutes } from './routes/experiments.js';
import { insightRoutes } from './routes/insights.js';
import { medicationRoutes } from './routes/medications.js';
import { readingRoutes } from './routes/readings.js';
import { reportRoutes } from './routes/reports.js';
import { sharedRoutes, visitRoutes } from './routes/visit.js';
import { createDoctorService } from './services/doctors.js';
import { createExperimentService } from './services/experiments.js';
import { createLessonService } from './services/lessons.js';
import { createMedicationService } from './services/medications.js';
import { createReadingService } from './services/readings.js';
import { createReportCache } from './services/reportCache.js';
import { createSessionService } from './services/sessions.js';
import { createUserService } from './services/users.js';
import { createVisitService } from './services/visit.js';

const FRONTEND = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));

/** Builds the Express app. `redis` is optional and only makes reports faster. `now` can be replaced in tests. */
export function createApp({ pool, redis = null, config, now = () => new Date() }) {
  const sessions = createSessionService(pool, config);
  const limiters = createLimiters(config.rateLimits);
  const reportCache = createReportCache(redis);
  const readings = createReadingService(pool, now, reportCache.clear);
  const experiments = createExperimentService(pool, now, readings);
  const medications = createMedicationService(pool, now);
  const services = {
    users: createUserService(pool),
    doctors: createDoctorService(pool),
    readings,
    reportCache,
    experiments,
    medications,
    lessons: createLessonService(now, readings, experiments),
    visits: createVisitService(pool, now, { readings, experiments, medications }),
    sessions,
    limiters,
    now,
  };

  async function requireUser(req, res, next) {
    req.user = await sessions.findUser(req);
    next(req.user ? undefined : unauthenticated());
  }
  const requireRole = (role) => (req, res, next) => next(req.user.role === role ? undefined : forbidden(`This is only for ${role} accounts.`));
  const patientOnly = [requireUser, requireRole('patient')];

  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.use(
    helmet({
      contentSecurityPolicy: {
        // Forcing https would break a plain-http deployment such as local Docker.
        directives: config.cookieSecure ? {} : { 'upgrade-insecure-requests': null },
      },
    }),
  );

  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store'); // health data must not stay in caches
    next();
  });
  // Before the rate limiter, so that platform health checks are never throttled.
  api.get('/health', async (req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });
  api.use(limiters.api, requireAppHeader, express.json({ limit: '10kb' }), cookieParser());
  api.use('/auth', authRoutes({ ...services, requireUser }));
  api.use('/account/doctors', patientOnly, myDoctorRoutes(services));
  api.use('/account', requireUser, accountRoutes(services));
  api.use('/readings', patientOnly, readingRoutes(services));
  api.use('/insights', patientOnly, insightRoutes(services));
  api.use('/reports', patientOnly, reportRoutes(services));
  api.use('/experiments', patientOnly, experimentRoutes(services));
  api.use('/medications', patientOnly, medicationRoutes(services));
  api.use('/visit', patientOnly, visitRoutes(services));
  api.use('/doctor', requireUser, requireRole('doctor'), doctorRoutes(services));
  api.use('/shared', limiters.shared, sharedRoutes(services)); // the link is the key, so no login
  api.use((req, res, next) => next(notFound('This API endpoint does not exist.')));
  app.use('/api', api);

  // In production one server provides both the API and the built frontend.
  if (existsSync(FRONTEND)) {
    app.use('/assets', express.static(`${FRONTEND}assets`, { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(FRONTEND));
    app.get('/{*path}', (req, res) => res.sendFile('index.html', { root: FRONTEND }));
  }

  app.use(errorHandler);
  return { app, sessions };
}
