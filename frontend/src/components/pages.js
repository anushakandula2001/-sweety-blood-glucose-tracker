import { Apple, CalendarDays, ClipboardList, House, Lightbulb, Settings, Stethoscope, Users } from 'lucide-react';

const TODAY = { to: '/', label: 'Today', icon: House };
const HISTORY = { to: '/history', label: 'History', icon: CalendarDays };
const INSIGHTS = { to: '/insights', label: 'Insights', icon: Lightbulb };
const EXPERIMENTS = { to: '/experiments', label: 'Experiments', icon: Apple, description: 'What food and activity do to you' };
const REPORTS = { to: '/reports', label: 'Reports', icon: ClipboardList, description: 'Daily and monthly figures' };
const SHARE = { to: '/share', label: 'Doctor and family', icon: Stethoscope, description: 'Prepare a visit, or let someone follow along' };
export const SETTINGS = { to: '/settings', label: 'Settings', icon: Settings, description: 'Text size, target range, medicines, account' };

/** A doctor has only these and Settings. */
export const DOCTOR_PAGES = [{ to: '/', label: 'Patients', icon: Users }];

/** The sidebar. */
export const GROUPS = [
  { title: 'Record', pages: [TODAY, HISTORY] },
  { title: 'Learn', pages: [INSIGHTS, EXPERIMENTS] },
  { title: 'Share', pages: [REPORTS, SHARE] },
];
/** Phones: three in the bottom bar, the rest behind Menu. */
export const MAIN_PAGES = [TODAY, HISTORY, INSIGHTS];
export const MORE_PAGES = [EXPERIMENTS, REPORTS, SHARE, SETTINGS];
