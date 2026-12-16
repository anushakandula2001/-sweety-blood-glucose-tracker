import { Apple, Lightbulb, Printer, WifiOff } from 'lucide-react';
import { formatTime } from '../lib/dates.js';
import { Brand } from './Brand.jsx';
import { DayRibbon } from './DayRibbon.jsx';

const EXAMPLE = [
  { id: 1, time: '07:05', value: 96 },
  { id: 2, time: '12:40', value: 118 },
  { id: 3, time: '15:10', value: 192 },
  { id: 4, time: '22:20', value: 134 },
];

export function AuthPage({ title, intro, children, footer }) {
  return (
    <div className="auth">
      <main className="auth-form">
        <Brand />
        <h1>{title}</h1>
        <p className="muted">{intro}</p>
        {children}
        <p className="muted">{footer}</p>
      </main>
      <aside className="auth-side">
        <h2>Every test strip teaches you something.</h2>
        <figure>
          <DayRibbon readings={EXAMPLE} low={70} high={180} unit="mg/dL" />
          <p className="lesson">
            <Lightbulb aria-hidden="true" />
            Up 74 mg/dL since your check before the meal at {formatTime('12:40')}.
          </p>
          <figcaption>An example day, and what one strip taught</figcaption>
        </figure>
        <ul>
          <li>
            <WifiOff aria-hidden="true" />
            Up to four readings a day, each in a few seconds, even offline
          </li>
          <li>
            <Apple aria-hidden="true" />
            Find out what rice, bread or a walk does to you
          </li>
          <li>
            <Printer aria-hidden="true" />
            Daily and monthly reports, ready to print for your doctor
          </li>
        </ul>
      </aside>
    </div>
  );
}
