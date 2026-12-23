import type { DeviceFlowStart } from './types.js';

// Public GitHub OAuth App Client ID used for CLI/Device Flow (can be overridden via env)
const DEFAULT_GITHUB_CLIENT_ID =
  process.env.NEXUS_GITHUB_CLIENT_ID ?? 'Iv1.b507a08c87ecfe98';

export async function startGithubDeviceFlow(): Promise<DeviceFlowStart> {
  const res = await fetch('https://github.com/login/device/code', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: DEFAULT_GITHUB_CLIENT_ID,
      scope: 'read:user',
    }),
  });

  if (!res.ok) {
    throw new Error(`GitHub Device Flow a échoué (${res.status})`);
  }

  const data = (await res.json()) as {
    device_code: string;
    user_code: string;
    verification_uri: string;
    expires_in: number;
    interval: number;
    error?: string;
    error_description?: string;
  };

  if (data.error) {
    throw new Error(data.error_description ?? data.error);
  }

  return {
    deviceCode: data.device_code,
    userCode: data.user_code,
    verificationUri: data.verification_uri,
    expiresIn: data.expires_in,
    interval: data.interval || 5,
  };
}

export async function pollGithubDeviceFlow(
  deviceCode: string,
): Promise<{ status: 'pending' | 'complete' | 'expired'; accessToken?: string; error?: string }> {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: DEFAULT_GITHUB_CLIENT_ID,
      device_code: deviceCode,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    }),
  });

  if (!res.ok) {
    return { status: 'expired', error: `HTTP ${res.status}` };
  }

  const data = (await res.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (data.access_token) {
    return { status: 'complete', accessToken: data.access_token };
  }

  if (data.error === 'authorization_pending' || data.error === 'slow_down') {
    return { status: 'pending' };
  }

  return {
    status: 'expired',
    error: data.error_description ?? data.error ?? 'Autorisation expirée',
  };
}
