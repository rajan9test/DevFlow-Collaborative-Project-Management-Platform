const STEPS = [
  { id: 'select', label: 'Choose file' },
  { id: 'map', label: 'Map columns' },
  { id: 'preview', label: 'Preview' },
  { id: 'confirm', label: 'Confirm' },
  { id: 'result', label: 'Done' },
];

export default function StepIndicator({ current }) {
  const currentIndex = STEPS.findIndex((step) => step.id === current);

  return (
    <ol className="stepper" aria-label="Import progress">
      {STEPS.map((step, index) => {
        const state = index < currentIndex ? 'complete' : index === currentIndex ? 'current' : 'upcoming';

        return (
          <li key={step.id} className={`step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="step-number" aria-hidden="true">{index + 1}</span>
            <span className="step-label">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
