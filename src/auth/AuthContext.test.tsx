// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
vi.mock('./supabaseClient', () => ({
  getAuthConfig: () => ({ url: 'u', anonKey: 'k', configured: true }),
  loadSupabaseClient: () => Promise.reject(new Error('chunk failed')),
}));
import { AuthProvider, useAuth } from './AuthContext';
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
function Probe() {
  return <p>{useAuth().state.mode}</p>;
}
describe('AuthProvider', () => {
  it('falls back to guest when the Supabase client fails to load', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(<AuthProvider><Probe /></AuthProvider>);
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(host.textContent).toBe('guest');
    act(() => root.unmount());
  });
});
