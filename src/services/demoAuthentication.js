const DEMO_ROLES = new Set(['resident', 'admin']);

// Frontend-only role entry for the current demo. This deliberately does not call authApi or issue a backend token.
export function enterDemoMode(email, password, role) {
  const normalizedEmail = typeof email === 'string' ? email.trim() : '';
  if (!normalizedEmail || typeof password !== 'string' || password.length === 0) {
    throw new Error('Enter an email address and password.');
  }
  if (!DEMO_ROLES.has(role)) throw new Error('Choose Resident or Administrator.');

  return { email: normalizedEmail, role, mode: 'demo' };
}
