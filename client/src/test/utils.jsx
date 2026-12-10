import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import LoginPage from '../pages/LoginPage.jsx';
import RegisterPage from '../pages/RegisterPage.jsx';

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

/** Render the auth routes inside a memory router. */
export function renderRoute(path, state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/" element={<h1>Home</h1>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );
}

/** Mock global fetch with a single JSON response. Returns the spy. */
export function mockFetchResponse(status, body) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(body === undefined ? '' : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' }
    })
  );
}

/** Mock fetch with a promise the test resolves manually (to observe loading states). */
export function mockPendingFetch() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  const spy = vi.spyOn(globalThis, 'fetch').mockReturnValue(promise);
  return {
    spy,
    respond: (status, body) => resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
  };
}
