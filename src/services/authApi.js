import { Platform } from 'react-native';

const AUTH_API_URL = process.env.EXPO_PUBLIC_AUTH_API_URL
  || (Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000');

async function request(path, { token, ...options } = {}) {
  let response;
  try {
    response = await fetch(`${AUTH_API_URL}${path}`, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    console.error(`[auth-api] Could not reach ${options.method || 'GET'} ${AUTH_API_URL}${path}. Is the backend running and reachable from this device?`, error?.message || error);
    throw new Error('Unable to connect to the sign-in service. Check your connection and try again.');
  }

  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.warn(`[auth-api] ${options.method || 'GET'} ${path} returned ${response.status}: ${data.error || 'request failed'}`);
    const error = new Error(data.error || 'Unable to sign in. Please try again.');
    error.status = response.status;
    throw error;
  }
  return data;
}

export function signIn(email, password) {
  return request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
}

export function getSession(token) {
  return request('/auth/session', { method: 'GET', token });
}

export function signOut(token) {
  return request('/auth/logout', { method: 'POST', token });
}
