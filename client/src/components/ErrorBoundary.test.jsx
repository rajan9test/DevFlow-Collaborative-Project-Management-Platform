import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';
import ErrorBoundary from './ErrorBoundary.jsx';

function ThrowingPage({ message = 'Render failed' }) {
  throw new Error(message);
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

test('contains a route render error while the surrounding application remains available', () => {
  render(
    <MemoryRouter initialEntries={['/broken']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <header>Application navigation</header>
      <Routes>
        <Route path="/broken" element={<ErrorBoundary><ThrowingPage /></ErrorBoundary>} />
        <Route path="/healthy" element={<p>Healthy route</p>} />
      </Routes>
    </MemoryRouter>
  );

  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(screen.getByText('Application navigation')).toBeInTheDocument();
  expect(screen.queryByText('Render failed')).not.toBeInTheDocument();
});

test('the app-level boundary catches errors outside route boundaries', () => {
  render(
    <ErrorBoundary>
      <ThrowingPage />
    </ErrorBoundary>
  );

  expect(screen.getByRole('heading', { name: 'This page couldn’t load' })).toBeInTheDocument();
});

test('retry renders the child again and recovers when the render failure is transient', () => {
  let shouldThrow = true;
  function SometimesFails() {
    if (shouldThrow) throw new Error('Temporary failure');
    return <p>Recovered content</p>;
  }

  render(<ErrorBoundary><SometimesFails /></ErrorBoundary>);
  expect(screen.getByRole('alert')).toBeInTheDocument();

  shouldThrow = false;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  expect(screen.getByText('Recovered content')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('a repeated failure stays recoverable after retry', () => {
  render(<ErrorBoundary><ThrowingPage /></ErrorBoundary>);

  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
});

test('go back uses browser history', () => {
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
  render(<ErrorBoundary><ThrowingPage /></ErrorBoundary>);

  fireEvent.click(screen.getByRole('button', { name: 'Go back' }));

  expect(back).toHaveBeenCalledOnce();
});

test('fallback UI does not expose raw errors, stack traces, or sensitive values', () => {
  const sensitiveMessage = 'token=secret-token form-email=private@example.com\n    at submit (form.jsx:10:2)';
  render(<ErrorBoundary><ThrowingPage message={sensitiveMessage} /></ErrorBoundary>);

  expect(screen.queryByText(/secret-token|private@example\.com|submit \(form\.jsx/)).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'This page couldn’t load' })).toBeInTheDocument();
});
