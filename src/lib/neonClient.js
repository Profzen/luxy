import { createAuthClient } from '@neon/auth';
import { createRealtimeClient } from '@neon/realtime/client';

const authUrl = import.meta.env.VITE_NEON_AUTH_URL || '';
const realtimeUrl = import.meta.env.VITE_NEON_REALTIME_URL || '';

export const authClient = authUrl ? createAuthClient(authUrl) : null;

export const realtimeClient = realtimeUrl
  ? createRealtimeClient({ url: realtimeUrl })
  : null;

export async function getAuthHeaders() {
  if (!authClient) return {};
  try {
    const res = await authClient.token();
    const token = res?.data?.token;
    if (token) {
      return { Authorization: `Bearer ${token}` };
    }
  } catch {
    // Not signed in
  }
  return {};
}
