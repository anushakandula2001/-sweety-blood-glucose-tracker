import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.jsx';
import { AuthProvider } from './context/AuthProvider.jsx';
import { addDays, addMinutes, nowIn } from './lib/dates.js';
import { outbox } from './lib/device.js';

const USER = {
  id: 'u1', fullName: 'Asha Rao', email: 'asha@example.com', timezone: 'Asia/Kolkata',
  unit: 'mg/dL', targetLow: 70, targetHigh: 180, plan: [],
};
const today = nowIn(USER.timezone).date;
const SLOTS = ['morning', 'after_breakfast', 'after_lunch', 'after_dinner'];
const sample = (id, value, time, slot = 'morning') => ({ id, value, time, date: today, slot, notes: null, tags: [] });
const fullDay = () => SLOTS.map((slot, index) => sample(slot, 100, `00:0${index}`, slot));

function figuresOf(readings) {
  const values = readings.map((reading) => reading.value);
  const count = values.length;
  return {
    count,
    minimum: count ? Math.min(...values) : null,
    maximum: count ? Math.max(...values) : null,
    average: count ? values.reduce((sum, value) => sum + value, 0) / count : null,
    low: 0,
    inRange: count,
    high: 0,
    daysWithReadings: count ? 1 : 0,
  };
}
const daysOf = (readings) => (readings.length ? [{ date: today, ...figuresOf(readings) }] : []);
const reportOf = (type, readings) => ({
  report: { type, from: today, to: today, readings, summary: figuresOf(readings), days: daysOf(readings) },
});
const insightsOf = (readings, changes) => ({
  insights: {
    days: 7, from: addDays(today, -6), to: today, summary: figuresOf(readings), previous: { summary: figuresOf([]) },
    daily: daysOf(readings), bySlot: [], patterns: [], habits: [], estimatedA1c: null, streak: 0, ...changes,
  },
});
/** Everything the Today page loads. `readings` may grow during a test. */
const todayRoutes = (readings, user = USER) => ({
  'GET /auth/me': { user },
  'GET /reports/daily': () => reportOf('daily', readings),
  'GET /reports/month-to-date': () => reportOf('month-to-date', readings),
  'GET /insights?days=7': () => insightsOf(readings),
  'GET /experiments/next': { next: null },
  'GET /medications': { medications: [] },
});
const failure = (status, code, message, fields) => ({ status, body: { error: { code, message, fields } } });

/** Renders the app at `path` with a fake server: { 'METHOD /path': body | { status, body } | function }. */
function start(path, routes) {
  const fetch = vi.fn(async (url, { method, body }) => {
    const key = `${method} ${url.replace('/api', '')}`;
    if (routes.offline?.()) throw new TypeError('Failed to fetch');
    if (!(key in routes)) throw new Error(`Unexpected request: ${key}`);
    const route = routes[key];
    const result = typeof route === 'function' ? route(body && JSON.parse(body)) : route;
    const { status, body: data } = result?.status ? result : { status: 200, body: result };
    return new Response(status === 204 ? null : JSON.stringify(data), { status });
  });
  vi.stubGlobal('fetch', fetch);
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
  return { fetch, user: userEvent.setup() };
}
const done = (user) => user.click(screen.getByRole('button', { name: 'Done' }));
const loggedOut = failure(401, 'UNAUTHENTICATED', 'Please log in to continue.');

beforeEach(() => {
  outbox.clear(USER.id);
  localStorage.clear();
});

describe('signing in', () => {
  it('sends visitors to login, then back to the page they wanted', async () => {
    const { user } = start('/settings', { 'GET /auth/me': loggedOut, 'POST /auth/login': { user: USER }, 'GET /medications': { medications: [] } });
    await user.type(await screen.findByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument();
  });

  it('shows why a login failed', async () => {
    const { user } = start('/login', {
      'GET /auth/me': loggedOut,
      'POST /auth/login': failure(401, 'INVALID_CREDENTIALS', 'The email or password is incorrect.'),
    });
    await user.type(await screen.findByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The email or password is incorrect.');
  });

  it('checks the registration form before sending it', async () => {
    const { user, fetch } = start('/register', { 'GET /auth/me': loggedOut });
    await user.type(await screen.findByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByText('Enter your name.')).toBeInTheDocument();
    expect(screen.getByText('Use at least 10 characters.')).toBeInTheDocument();
    expect(screen.getByLabelText('Full name')).toHaveFocus();
    expect(fetch).toHaveBeenCalledTimes(1); // only /auth/me
  });

  it('offers a retry when the server is down, instead of logging out', async () => {
    start('/', { 'GET /auth/me': failure(500, 'INTERNAL_ERROR', 'Oops') });
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('today', () => {
  const typeValue = async (user, value) => user.type(screen.getByLabelText(/^Number on your meter/), value);
  const save = (user) => user.click(screen.getByRole('button', { name: 'Save reading' }));

  it('adds a reading and refreshes the page', async () => {
    const saved = [];
    const { user } = start('/', {
      ...todayRoutes(saved),
      'POST /readings': (body) => {
        saved.push({ ...body, id: 'r1' });
        return { reading: saved[0], lesson: { type: 'usual', slot: 'after_lunch', usual: 150, difference: -27, count: 8 } };
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Add your first reading today' }));
    await save(user);
    expect(screen.getByText('Please enter a glucose value.')).toBeInTheDocument();
    await typeValue(user, '20');
    await save(user);
    expect(screen.getByText('Value must be between 40 and 600 mg/dl.')).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/^Number on your meter/));

    await typeValue(user, '123');
    await user.click(screen.getByRole('radio', { name: 'After lunch' }));
    await save(user);
    expect(await screen.findByText('27 mg/dL lower than your usual reading after lunch, which is 150 mg/dL.')).toBeInTheDocument();
    await done(user);
    expect(await screen.findByRole('heading', { name: '1 of 4 recorded' })).toBeInTheDocument();
    expect(saved[0]).toMatchObject({ value: 123, date: today, slot: 'after_lunch' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('works in mmol/L but always sends mg/dL', async () => {
    const saved = [];
    const { user } = start('/', {
      ...todayRoutes([], { ...USER, unit: 'mmol/L' }),
      'POST /readings': (body) => {
        saved.push(body);
        return { reading: { ...body, id: 'r1' } };
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Add your first reading today' }));
    await typeValue(user, '5.6');
    expect(within(screen.getByRole('dialog')).getByText('In range')).toBeInTheDocument();
    await save(user);
    await vi.waitFor(() => expect(saved[0]?.value).toBe(101));
  });

  it('shows safety information after a very low reading', async () => {
    const { user } = start('/', { ...todayRoutes([]), 'POST /readings': (body) => ({ reading: { ...body, id: 'r1' } }) });
    await user.click(await screen.findByRole('button', { name: 'Add your first reading today' }));
    await typeValue(user, '45');
    await save(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('45 mg/dL is very low.');
    await user.click(screen.getByRole('button', { name: 'I understand' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('turns the daily plan into places to fill', async () => {
    const plan = [{ time: '00:00', slot: 'morning' }, { time: '23:59', slot: 'after_dinner' }];
    const { user } = start('/', todayRoutes([], { ...USER, plan }));
    await user.click(await screen.findByRole('button', { name: /After dinner.*around.*Record/ }));
    expect(screen.getByRole('radio', { name: 'After dinner' })).toBeChecked();
    expect(screen.getAllByRole('radio').map((radio) => radio.value)).toEqual(SLOTS);
  });

  it('offers no fifth reading', async () => {
    start('/', todayRoutes(fullDay()));
    expect(await screen.findByText('All 4 readings recorded today')).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).queryByRole('button', { name: /Add|Record/ })).not.toBeInTheDocument();
  });

  it('explains a full day instead of showing a form that cannot be saved', async () => {
    const yesterday = addDays(today, -1);
    const full = fullDay();
    const { user, fetch } = start('/', { ...todayRoutes(full), [`GET /reports/daily?date=${yesterday}`]: { report: { ...reportOf('daily', full).report, from: yesterday, to: yesterday } } });
    await screen.findByText('All 4 readings recorded today');
    await user.click(screen.getAllByRole('button', { name: 'Add reading' })[0]);
    const dialog = screen.getByRole('dialog', { name: 'Today is complete' });
    expect(within(dialog).getAllByRole('button', { name: /^Edit the/ })).toHaveLength(4);
    expect(screen.queryByLabelText(/^Number on your meter/)).not.toBeInTheDocument();

    // Another day can be chosen, and a full one is named before anything is sent.
    await user.click(within(dialog).getByRole('button', { name: 'Add to another day' }));
    expect(screen.getByLabelText('Date')).toHaveValue(yesterday);
    expect(await screen.findByText(/already has 4 readings, the most for one day/)).toBeInTheDocument();
    await typeValue(user, '120');
    await save(user);
    expect(screen.getByText('You can add only 4 readings per day.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, { method }]) => method === 'POST')).toBe(false);
  });

  it('says which of the four readings this is', async () => {
    const { user } = start('/', todayRoutes([sample('a', 100, '00:01'), sample('b', 110, '00:02', 'after_lunch')]));
    await user.click((await screen.findAllByRole('button', { name: 'Add reading' }))[0]);
    expect(await screen.findByText('Reading 3 of 4 today')).toBeInTheDocument();
  });

  it('allows one reading per slot, and says so before anything is sent', async () => {
    const { user, fetch } = start('/', todayRoutes([sample('a', 100, '00:01', 'after_lunch')]));
    await user.click((await screen.findAllByRole('button', { name: 'Add reading' }))[0]);
    expect(await screen.findByRole('radio', { name: /After lunch.*Recorded/ })).not.toBeChecked(); // a taken slot is never suggested
    await typeValue(user, '120');
    await user.click(screen.getByRole('radio', { name: /After lunch/ }));
    const message = 'You already have an After lunch reading for this date.';
    expect(screen.getByText(message)).toBeInTheDocument();
    await save(user);
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, { method }]) => method === 'POST')).toBe(false);
    await user.click(screen.getByRole('radio', { name: 'Morning (fasting)' }));
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });

  it('refuses a date in the future', async () => {
    const { user, fetch } = start('/', todayRoutes([]));
    await user.click(await screen.findByRole('button', { name: 'Add your first reading today' }));
    await typeValue(user, '120');
    await user.click(screen.getByRole('button', { name: 'Change time' }));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: addDays(today, 1) } });
    await save(user);
    expect(screen.getByText('Date cannot be in the future.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, { method }]) => method === 'POST')).toBe(false);
  });

  it('changes a reading without counting it against itself', async () => {
    const saved = [];
    const { user } = start('/', {
      ...todayRoutes(fullDay()),
      'PUT /readings/after_lunch': (body) => {
        saved.push(body);
        return { reading: { ...body, id: 'after_lunch' }, lesson: null };
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Edit the After lunch reading' }));
    const value = screen.getByLabelText(/^Number on your meter/);
    expect(value).toHaveValue('100');
    await user.clear(value);
    await user.type(value, '142');
    await save(user);
    expect(await screen.findByRole('heading', { name: 'Reading saved' })).toBeInTheDocument();
    expect(saved[0]).toMatchObject({ value: 142, date: today, slot: 'after_lunch' });
  });
});

describe('history', () => {
  it('keeps the form open and explains when the day is already full', async () => {
    const message = 'You can add only 4 readings per day.';
    const { user } = start('/history?view=list', {
      'GET /auth/me': { user: USER },
      'GET /readings': { readings: [], page: 1, total: 0, totalPages: 1 },
      'GET /reports/daily': reportOf('daily', []),
      'POST /readings': failure(409, 'DAILY_LIMIT_REACHED', message, { date: message }),
    });
    await user.click(await screen.findByRole('button', { name: 'Record your first reading' }));
    await user.type(screen.getByLabelText(/^Number on your meter/), '123');
    await user.click(screen.getByRole('button', { name: 'Save reading' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Number on your meter/)).toHaveValue('123');
  });

  it('asks before deleting', async () => {
    let readings = [sample('r1', 140, '00:01')];
    const { user, fetch } = start('/history?view=list', {
      'GET /auth/me': { user: USER },
      'GET /readings': () => ({ readings, page: 1, total: readings.length, totalPages: 1 }),
      'DELETE /readings/r1': () => {
        readings = [];
        return { status: 204 };
      },
    });
    await user.click(await screen.findByRole('button', { name: /^Delete 140/ }));
    expect(fetch.mock.calls.some(([, options]) => options.method === 'DELETE')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Delete reading' }));
    expect(await screen.findByText('No readings yet.')).toBeInTheDocument();
  });

  it('returns to login when the session has ended', async () => {
    start('/history?view=list', { 'GET /auth/me': { user: USER }, 'GET /readings': loggedOut });
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });
});

describe('reports', () => {
  it('shows the figures and switches between report types', async () => {
    const readings = [sample('a', 100, '00:01'), sample('b', 150, '00:02', 'after_lunch')];
    const { user } = start('/reports', {
      'GET /auth/me': { user: USER },
      'GET /reports/daily': reportOf('daily', readings),
      [`GET /reports/daily?date=${addDays(today, -1)}`]: reportOf('daily', readings),
      [`GET /reports/monthly?date=${addDays(today, -1)}`]: reportOf('monthly', []),
    });
    const summary = await screen.findByRole('region', { name: 'Summary' });
    expect(within(summary).getByText('Average').nextElementSibling).toHaveTextContent('125 mg/dL');
    expect(within(summary).getByText('Lowest').nextElementSibling).toHaveTextContent('100 mg/dL');
    expect(within(summary).getByText('Highest').nextElementSibling).toHaveTextContent('150 mg/dL');

    const table = screen.getByRole('region', { name: /^Every reading/ });
    expect(within(table).getByText('After lunch')).toBeInTheDocument();

    // The selected date stays when the type changes.
    fireEvent.change(screen.getByLabelText('Selected date'), { target: { value: addDays(today, -1) } });
    await user.click(screen.getByRole('link', { name: 'Monthly' }));
    expect(await screen.findByText('No readings were recorded in this period.')).toBeInTheDocument();
    expect(screen.getByLabelText('Selected date')).toHaveValue(addDays(today, -1));
  });
});

describe('insights', () => {
  it('compares with the period before and puts patterns into words', async () => {
    const readings = [sample('a', 120, '00:01')];
    start('/insights?days=7', {
      'GET /auth/me': { user: USER },
      'GET /insights?days=7': insightsOf(readings, {
        previous: { summary: figuresOf([sample('b', 150, '00:01')]) },
        patterns: [{ type: 'repeated_low', slot: 'morning', matching: 3, count: 6 }],
        habits: [{ slot: 'after_dinner', tag: 'active', difference: -32, count: 5, others: 9 }],
      }),
    });
    expect(await screen.findByText('30 lower than the period before')).toBeInTheDocument();
    expect(screen.getByText(/Morning \(fasting\): 3 of 6 readings were below target. Worth raising with your care team/)).toBeInTheDocument();
    expect(screen.getByText(/After being active, readings after dinner average 32 mg\/dL lower/)).toBeInTheDocument();
    expect(screen.getByText(/Needs at least 30 readings/)).toBeInTheDocument();
  });
});

describe('settings', () => {
  it('converts the target range with the unit and saves mg/dL', async () => {
    const { user, fetch } = start('/settings', {
      'GET /auth/me': { user: USER },
      'GET /medications': { medications: [] },
      'PUT /account/preferences': (body) => ({ user: { ...USER, ...body } }),
    });
    await user.click(await screen.findByRole('radio', { name: 'mmol/L' }));
    expect(screen.getByLabelText('Lowest')).toHaveValue('3.9');
    expect(screen.getByLabelText('Highest')).toHaveValue('10.0');
    await user.click(screen.getByRole('button', { name: 'Save preferences' }));
    expect(await screen.findByText('Preferences saved')).toBeInTheDocument();
    const [, options] = fetch.mock.calls.find(([, { method }]) => method === 'PUT');
    expect(JSON.parse(options.body)).toEqual({ unit: 'mmol/L', targetLow: 70, targetHigh: 180, plan: [] });
  });
});

describe('without a connection', () => {
  it('keeps the reading on the device, shows it, and sends it once when the server is back', async () => {
    let offline = false;
    const saved = [];
    const { user } = start('/', {
      ...todayRoutes(saved),
      offline: () => offline,
      'POST /readings': (body) => {
        saved.push({ ...body, id: 'r1' });
        return { reading: saved[0], lesson: null };
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Add your first reading today' }));
    offline = true;
    await user.type(screen.getByLabelText(/^Number on your meter/), '123');
    await user.click(screen.getByRole('button', { name: 'Save reading' }));
    expect(await screen.findByRole('heading', { name: 'Kept on this device' })).toBeInTheDocument();
    await done(user);
    expect(await screen.findByRole('heading', { name: '1 of 4 recorded' })).toBeInTheDocument();
    expect(screen.getByText('On this device')).toBeInTheDocument();
    expect(screen.getByText(/You can still add readings/)).toBeInTheDocument();

    offline = false;
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(outbox.list(USER.id)).toEqual([]));
    expect(saved).toHaveLength(1);
    expect(saved[0].clientId).toMatch(/^[0-9a-f-]{36}$/);
    await vi.waitFor(() => expect(screen.queryByText('On this device')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: '1 of 4 recorded' })).toBeInTheDocument();
  });

  const waiting = { clientId: '7d0f1b1e-6f0c-4c59-9c39-0a7c8a7b7f11', value: 140, date: today, time: '00:00', slot: 'morning', notes: null, tags: [] };

  it('shows a refused reading instead of losing it', async () => {
    outbox.add(USER.id, waiting);
    const message = 'You can add only 4 readings per day.';
    const { user } = start('/', { ...todayRoutes([]), 'POST /readings': failure(409, 'DAILY_LIMIT_REACHED', message, { date: message }) });
    expect(await screen.findByText(new RegExp(`could not be saved to your account. ${message}`))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(outbox.list(USER.id)).toEqual([]);
  });

  it('never sends readings to another account', async () => {
    outbox.add(USER.id, waiting);
    let calls = 0;
    const { fetch } = start('/', {
      ...todayRoutes([]),
      'GET /auth/me': () => ({ user: calls++ === 0 ? USER : { ...USER, id: 'someone-else' } }),
    });
    expect(await screen.findByText('On this device')).toBeInTheDocument();
    await vi.waitFor(() => expect(calls).toBeGreaterThan(1));
    expect(fetch.mock.calls.some(([, { method }]) => method === 'POST')).toBe(false);
    expect(outbox.list(USER.id)).toHaveLength(1);
  });
});

describe('experiments', () => {
  const figures = (count, average = null) => ({ count, average, minimum: average, maximum: average });
  const experiment = {
    id: 'e1', title: 'Does a walk help?', conditionA: 'No walk', conditionB: 'Walk', tries: 3, finished: false,
    trials: [], a: figures(2, 65), b: figures(2, 25), remaining: 2, nextCondition: 'a',
    conclusion: { type: 'comparison', difference: -40, verdict: 'lower' },
  };

  it('puts the result into words', async () => {
    start('/experiments', {
      'GET /auth/me': { user: USER },
      'GET /reports/daily': reportOf('daily', []),
      'GET /experiments': { experiments: [experiment] },
    });
    expect(
      await screen.findByText('“Walk” ended 40 mg/dL lower than “No walk”.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start: No walk' })).toBeInTheDocument();
  });

  it('does not start a try without room for both checks', async () => {
    start('/experiments', {
      'GET /auth/me': { user: USER },
      'GET /reports/daily': reportOf('daily', [sample('a', 100, '00:00', 'after_breakfast'), sample('b', 100, '00:00', 'after_lunch')]),
      'GET /experiments': { experiments: [experiment] },
    });
    expect(await screen.findByText(/Today has no meal left with both free/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Start/ })).not.toBeInTheDocument();
  });

  it('brings the second check to Today when it is due', async () => {
    const before = { id: 'b', value: 110, slot: 'after_breakfast', ...addMinutes(nowIn(USER.timezone), -125) };
    const trial = { id: 't1', condition: 'b', before, after: null, state: 'waiting' };
    const sent = [];
    const { user } = start('/', {
      ...todayRoutes([]),
      'GET /experiments/next': { next: { type: 'waiting', experiment, trial, dueMinutes: 120 } },
      'PUT /experiments/e1/trials/t1/after': (body) => {
        sent.push(body.reading);
        return { reading: { id: 'x', ...body.reading }, experiment };
      },
    });
    expect(await screen.findByRole('heading', { name: 'Time for your second check' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Record second check' }));
    await user.type(screen.getByLabelText(/^Number on your meter/), '142');
    await user.click(screen.getByRole('button', { name: 'Save reading' }));
    expect(await screen.findByText('Walk: up 32 mg/dL on this try.')).toBeInTheDocument();
    expect(sent[0]).toMatchObject({ value: 142, slot: 'after_lunch' });
  });
});

describe('doctors', () => {
  const doctor = { ...USER, id: 'd1', fullName: 'Dr Mehta', email: 'mehta@example.com', role: 'doctor' };
  const patient = { id: 'p1', fullName: 'Asha Rao', timezone: USER.timezone, unit: 'mmol/L', targetLow: 70, targetHigh: 180 };

  it('choose their patient and read the reports in the patient’s own unit', async () => {
    const { user } = start('/', {
      'GET /auth/me': { user: doctor },
      'GET /doctor/patients': { patients: [{ ...patient, latestReading: { date: today, slot: 'after_lunch', value: 190 } }] },
      'GET /doctor/patients/p1': { patient },
      'GET /doctor/patients/p1/reports/daily': reportOf('daily', [sample('a', 101, '00:01', 'after_lunch')]),
      'GET /doctor/patients/p1/reports/month-to-date': reportOf('month-to-date', []),
    });
    const link = await screen.findByRole('link', { name: /^Asha Rao.*Latest: 10.5 mmol\/L, after lunch.*High/ });
    expect(screen.queryByRole('button', { name: 'Add reading' })).not.toBeInTheDocument();
    await user.click(link);
    expect(await screen.findByRole('heading', { name: 'Asha Rao', level: 1 })).toBeInTheDocument();
    const summary = await screen.findByRole('region', { name: 'Summary' });
    expect(within(summary).getByText('Average').nextElementSibling).toHaveTextContent('5.6 mmol/L');
    expect(screen.queryByRole('link', { name: 'Export CSV' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Month to date' }));
    expect(await screen.findByText('No readings were recorded in this period.')).toBeInTheDocument();
  });

  it('are told how to get their first patient', async () => {
    start('/history', { 'GET /auth/me': { user: doctor }, 'GET /doctor/patients': { patients: [] } });
    expect(await screen.findByText('No patient has added you yet.')).toBeInTheDocument(); // there is no history for a doctor
    expect(screen.getByText('mehta@example.com')).toBeInTheDocument();
  });

  it('register as a doctor and skip the glucose settings', async () => {
    const sent = [];
    const { user } = start('/register', {
      'GET /auth/me': loggedOut,
      'POST /auth/register': (body) => {
        sent.push(body);
        return { user: doctor };
      },
      'GET /doctor/patients': { patients: [] },
    });
    await user.click(await screen.findByRole('radio', { name: 'I am a doctor' }));
    await user.type(screen.getByLabelText('Full name'), 'Dr Mehta');
    await user.type(screen.getByLabelText('Email'), 'mehta@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('heading', { name: 'Your patients' })).toBeInTheDocument();
    expect(sent[0]).toMatchObject({ role: 'doctor', email: 'mehta@example.com' });
  });

  it('are added and removed by the patient', async () => {
    let doctors = [];
    const { user } = start('/share', {
      'GET /auth/me': { user: USER },
      'GET /visit/questions': { questions: [] },
      'GET /visit/links': { links: [] },
      'GET /visit?days=30': { visit: { kind: 'doctor', report: reportOf('range', []).report } },
      'GET /account/doctors': () => ({ doctors }),
      'POST /account/doctors': ({ email }) => {
        if (email !== doctor.email) return failure(404, 'DOCTOR_NOT_FOUND', 'No doctor account', { email: 'No doctor account uses this email address.' });
        doctors = [{ id: 'd1', fullName: 'Dr Mehta', email }];
        return { doctor: doctors[0] };
      },
      'DELETE /account/doctors/d1': () => {
        doctors = [];
        return { status: 204 };
      },
    });
    const email = await screen.findByLabelText('Your doctor’s email');
    await user.type(email, 'wrong@example.com');
    await user.click(screen.getByRole('button', { name: 'Give access' }));
    expect(await screen.findByText('No doctor account uses this email address.')).toBeInTheDocument();
    await user.clear(email);
    await user.type(email, doctor.email);
    await user.click(screen.getByRole('button', { name: 'Give access' }));
    await user.click(await screen.findByRole('button', { name: 'Remove Dr Mehta' }));
    await user.click(screen.getByRole('button', { name: 'Remove access' }));
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'Remove Dr Mehta' })).not.toBeInTheDocument());
  });
});

describe('a shared page', () => {
  const route = { 'GET /auth/me': loggedOut };

  it('opens without an account, in the patient’s unit', async () => {
    const tokens = [];
    start('/shared#secret', {
      ...route,
      'POST /shared': ({ token }) => {
        tokens.push(token);
        return {
          shared: {
            kind: 'doctor', expiresAt: '2030-01-01T00:00:00Z', ...reportOf('range', [sample('a', 101, '00:01')]),
            patient: { fullName: 'Asha Rao', unit: 'mmol/L', targetLow: 70, targetHigh: 180 },
            questions: [{ id: 'q', text: 'Is my target right?' }], patterns: [], habits: [], experiments: [], medications: [], bySlot: [],
          },
        };
      },
    });
    expect(await screen.findByRole('heading', { name: 'Asha Rao: glucose summary' })).toBeInTheDocument();
    expect(screen.getByText('Average').nextElementSibling).toHaveTextContent('5.6 mmol/L');
    expect(screen.getByText('Is my target right?')).toBeInTheDocument();
    expect(tokens[0]).toBe('secret');
  });

  it('explains a link that no longer works', async () => {
    start('/shared#old', { ...route, 'POST /shared': failure(404, 'NOT_FOUND', 'x') });
    expect(await screen.findByRole('alert')).toHaveTextContent('Ask the person who sent it for a new one.');
  });
});
