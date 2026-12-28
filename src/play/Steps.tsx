import { IconCheck } from '../components/Icons';
import type { ClueStep } from '../shared/clueSteps';

/** "Step 2 of 2: Answer the question", with the finished steps ticked. Nothing for a one-step checkpoint. */
export function Steps({ steps }: { steps: ClueStep[] }) {
  if (!steps.length) return null;
  const now = steps.findIndex((s) => !s.isDone);
  return (
    <ol className="clue-steps" aria-label="Steps at this checkpoint">
      {steps.map((s, i) => (
        <li key={s.id} className={s.isDone ? 'done' : i === now ? 'now' : 'later'} aria-current={i === now ? 'step' : undefined}>
          <span className="clue-step-mark" aria-hidden>{s.isDone ? <IconCheck size={14} /> : i + 1}</span>
          <span>{i === now && <span className="clue-step-count">Step {i + 1} of {steps.length}</span>}{s.isDone ? s.done : s.todo}</span>
        </li>
      ))}
    </ol>
  );
}
