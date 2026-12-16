import { useState } from 'react';
import { useForm } from '../hooks/useForm.js';
import { api } from '../lib/api.js';
import { checkRequired } from '../lib/validation.js';
import { Alert } from './Alert.jsx';
import { Choice } from './Choice.jsx';
import { Dialog } from './Dialog.jsx';
import { Field } from './Field.jsx';

const IDEAS = [
  { title: 'What does rice do to me?', conditionA: 'A meal with rice', conditionB: '' },
  { title: 'Does a walk after eating help?', conditionA: 'Same meal, no walk', conditionB: 'Same meal, then a walk' },
  { title: 'Do vegetables first make a difference?', conditionA: 'Everything together', conditionB: 'Vegetables first' },
  { title: 'White or wholegrain bread?', conditionA: 'White bread', conditionB: 'Wholegrain bread' },
  { title: 'What does my usual breakfast do?', conditionA: 'My usual breakfast', conditionB: '' },
];
const KINDS = [
  { value: 'one', label: 'One thing' },
  { value: 'two', label: 'Compare two things' },
];
const TRIES = ['2', '3', '4', '5'].map((value) => ({ value, label: value }));

function ExperimentForm({ idea, onBack, onCreated }) {
  const [kind, setKind] = useState(idea.conditionB ? 'two' : 'one');
  const form = useForm({
    initial: { ...idea, tries: '3' },
    validate: ({ title, conditionA, conditionB }) => ({
      title: checkRequired(title, 'Enter a question.'),
      conditionA: checkRequired(conditionA, 'Enter what you want to test.'),
      conditionB: kind === 'two' ? checkRequired(conditionB, 'Enter what to compare it with.') : undefined,
    }),
    async submit({ conditionB, tries, ...values }) {
      await api.post('/experiments', { ...values, conditionB: kind === 'two' ? conditionB : null, tries: Number(tries) });
      onCreated();
    },
  });
  return (
    <form onSubmit={form.onSubmit} noValidate>
      {form.formError && <Alert>{form.formError}</Alert>}
      <Field label="Your question" maxLength={100} {...form.field('title')} />
      <Choice label="What do you want to test?" className="choice-chips" options={KINDS} value={kind} onChange={setKind} />
      <Field label={kind === 'two' ? 'First' : 'Food or activity'} maxLength={60} {...form.field('conditionA')} />
      {kind === 'two' && <Field label="Second" maxLength={60} {...form.field('conditionB')} />}
      <Choice
        label={kind === 'two' ? 'Tries of each' : 'Number of tries'}
        className="choice-chips"
        options={TRIES}
        value={form.values.tries}
        onChange={(tries) => form.setValue('tries', tries)}
      />
      <p className="field-hint">
        Take your medicines as usual, and keep the portion and time of day alike. If a medicine you take can cause lows, ask your care team before
        eating less or exercising more.
      </p>
      <div className="dialog-actions">
        <button type="button" className="button button-secondary" onClick={onBack}>
          Back
        </button>
        <button type="submit" className="button" disabled={form.submitting}>
          Create experiment
        </button>
      </div>
    </form>
  );
}

export function ExperimentDialog({ onClose, onCreated }) {
  const [idea, setIdea] = useState(null);
  return (
    <Dialog title={idea ? 'Plan your experiment' : 'What would you like to know?'} onClose={onClose}>
      {idea ? (
        <ExperimentForm
          idea={idea}
          onBack={() => setIdea(null)}
          onCreated={() => {
            onCreated();
            onClose();
          }}
        />
      ) : (
        <div className="ideas">
          {IDEAS.map((item) => (
            <button key={item.title} type="button" className="button button-secondary" onClick={() => setIdea(item)}>
              {item.title}
            </button>
          ))}
          <button type="button" className="button button-quiet" onClick={() => setIdea({ title: '', conditionA: '', conditionB: '' })}>
            Ask my own question
          </button>
        </div>
      )}
    </Dialog>
  );
}
