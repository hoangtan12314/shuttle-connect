import { fetchAuthSession } from 'aws-amplify/auth';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '@/test/mocks/server';
import { apiRequest } from './client';

vi.mock('aws-amplify/auth', () => ({ fetchAuthSession: vi.fn() }));
vi.mock('../config', () => ({ CONFIG: { apiUrl: 'https://api.test' } }));

const sentHeader = async () => {
  let header: string | null = null;
  server.use(
    http.get('https://api.test/ping', ({ request }) => {
      header = request.headers.get('Authorization');
      return HttpResponse.json({ success: true, data: null });
    }),
  );
  await apiRequest('/ping');
  return header;
};

it('sends the ID token of the current session', async () => {
  vi.mocked(fetchAuthSession).mockResolvedValue({
    tokens: { idToken: { toString: () => 'id-token' } },
  } as Awaited<ReturnType<typeof fetchAuthSession>>);

  await expect(sentHeader()).resolves.toBe('Bearer id-token');
});

it('sends no token when the session cannot be refreshed', async () => {
  vi.mocked(fetchAuthSession).mockRejectedValue(new Error('revoked'));

  await expect(sentHeader()).resolves.toBeNull();
});
