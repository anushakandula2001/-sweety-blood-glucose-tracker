import { Apple, CalendarRange, ChartNoAxesColumn, Clock, Lightbulb, List, MessageCircleQuestionMark, Pill } from 'lucide-react';
import { useGlucose } from '../hooks/useGlucose.js';
import { conclusionText, habitText, momentLabel, patternText } from '../lib/words.js';
import { contextLabel } from '../lib/glucose.js';
import { GlucoseChart } from './GlucoseChart.jsx';
import { ReadingsTable } from './ReadingsTable.jsx';
import { Summary } from './Summary.jsx';

function Section({ heading: Heading, icon: Icon, title, children }) {
  return (
    <section className="card">
      <Heading>
        <Icon aria-hidden="true" />
        {title}
      </Heading>
      {children}
    </section>
  );
}

/** The page a doctor reads: questions first, then the figures, then the details. */
export function VisitSummary({ visit, heading = 'h2' }) {
  const glucose = useGlucose();
  const { show, unit } = glucose;
  const { report, questions = [], patterns = [], habits = [], experiments = [], medications = [], byContext = [] } = visit;
  const { summary } = report;
  const findings = [
    ...patterns.map((pattern) => patternText(pattern, glucose)),
    ...habits.map((habit) => habitText(habit, glucose)),
  ];
  return (
    <>
      <div className="visit-pair">
        {questions.length > 0 && (
          <Section heading={heading} icon={MessageCircleQuestionMark} title="Questions for this visit">
            <ol className="questions">
              {questions.map(({ id, text }) => (
                <li key={id}>{text}</li>
              ))}
            </ol>
          </Section>
        )}
        {findings.length > 0 && (
          <Section heading={heading} icon={Lightbulb} title="What stands out">
            <ul className="bullets">
              {findings.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </Section>
        )}
      </div>
      {summary.count === 0 ? (
        <p className="card empty">No readings were recorded in this period.</p>
      ) : (
        <>
          <Section heading={heading} icon={ChartNoAxesColumn} title="Overview">
            <Summary summary={summary} />
          </Section>
          <Section heading={heading} icon={CalendarRange} title="Day by day">
            <GlucoseChart trend report={report} />
          </Section>
        </>
      )}
      {byContext.length > 0 && (
        <Section heading={heading} icon={Clock} title="By moment of the day">
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Figures by moment of the day">
            <table>
              <thead>
                <tr>
                  <th scope="col">Moment</th>
                  <th scope="col" className="number">Readings</th>
                  <th scope="col" className="number">Average ({unit})</th>
                  <th scope="col" className="number">Lowest</th>
                  <th scope="col" className="number">Highest</th>
                  <th scope="col" className="number">Low</th>
                  <th scope="col" className="number">High</th>
                </tr>
              </thead>
              <tbody>
                {byContext.map((entry) => (
                  <tr key={entry.context}>
                    <td className="nowrap">{contextLabel(entry.context)}</td>
                    <td className="number">{entry.count}</td>
                    <td className="number">{show(entry.average)}</td>
                    <td className="number">{show(entry.minimum)}</td>
                    <td className="number">{show(entry.maximum)}</td>
                    <td className="number">{entry.low}</td>
                    <td className="number">{entry.high}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      <div className="visit-pair">
        {experiments.length > 0 && (
          <Section heading={heading} icon={Apple} title="Food and activity experiments">
            <ul className="bullets">
              {experiments.map((experiment) => (
                <li key={experiment.id}>
                  <strong>{experiment.title}</strong> {conclusionText(experiment, glucose, { full: true })}
                </li>
              ))}
            </ul>
            <p className="field-hint">Change from before the meal to one to four hours after, measured at home by the patient.</p>
          </Section>
        )}
        {medications.length > 0 && (
          <Section heading={heading} icon={Pill} title="Medicines ticked as taken">
            <ul className="bullets">
              {medications.map(({ name, moment, ticked, days }) => (
                <li key={`${name} ${moment}`}>
                  <strong>{name}</strong>, {momentLabel(moment).toLowerCase()}: {ticked} of {days} {days === 1 ? 'day' : 'days'}
                </li>
              ))}
            </ul>
            <p className="field-hint">A day without a tick may also mean that it was not recorded.</p>
          </Section>
        )}
      </div>
      {summary.count > 0 && (
        <Section heading={heading} icon={List} title="All readings">
          <ReadingsTable caption="Every reading in this period, oldest first" readings={report.readings} />
        </Section>
      )}
    </>
  );
}
