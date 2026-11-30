import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createConnection } from 'node:net';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backendPath = resolve(projectRoot, 'backend/server.cjs');
const expoCliPath = resolve(projectRoot, 'node_modules/expo/bin/cli');
const port = Number(process.env.EXPO_PUBLIC_AUTH_API_PORT || process.env.PORT || 3000);
const metroPort = Number(process.env.RCT_METRO_PORT || 8081);
const healthUrl = `http://127.0.0.1:${port}/health`;
const expectedBackendBuild = 'announcement-calendar-projection-v1';
let backend = null;
let expo = null;
let stopping = false;

async function getBackendHealth() {
  try {
    const response = await fetch(healthUrl, { signal: AbortSignal.timeout(1000) });
    if (!response.ok) return null;
    const result = await response.json();
    return result.status === 'ok' ? result : null;
  } catch {
    return null;
  }
}

async function isBackendReady() {
  return (await getBackendHealth())?.build === expectedBackendBuild;
}

function stopChildren(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  if (expo && expo.exitCode === null) expo.kill();
  if (backend && backend.exitCode === null) backend.kill();
  process.exitCode = exitCode;
}

async function isPortAvailable(portToCheck) {
  return new Promise((resolvePort) => {
    const socket = createConnection({ host: '127.0.0.1', port: portToCheck });
    socket.setTimeout(500);
    socket.once('connect', () => { socket.destroy(); resolvePort(false); });
    socket.once('timeout', () => { socket.destroy(); resolvePort(false); });
    socket.once('error', () => resolvePort(true));
  });
}

process.on('SIGINT', () => stopChildren(130));
process.on('SIGTERM', () => stopChildren(143));

if (!(await isPortAvailable(metroPort))) {
  console.error(`Metro port ${metroPort} is already occupied. Stop the Metro process using that port, then restart with npm start. The launcher will not kill an unknown process or silently move Metro to another port.`);
  process.exit(1);
}

const existingBackend = await getBackendHealth();
if (existingBackend && existingBackend.build !== expectedBackendBuild) {
  console.error(`An older e-Barangay backend is already running on port ${port}. Stop that backend process, then run npm start again so the Android app uses the current event validation and connection fixes.`);
  process.exit(1);
}
const backendAlreadyRunning = existingBackend?.build === expectedBackendBuild;
if (!backendAlreadyRunning) {
  const backendEnv = { ...process.env, PORT: String(port), HOST: '0.0.0.0' };
  backend = spawn(process.execPath, [backendPath], { cwd: projectRoot, env: backendEnv, stdio: 'inherit' });
  backend.once('error', (error) => {
    console.error(`Unable to start the local API: ${error.message}`);
    stopChildren(1);
  });
  backend.once('exit', (code) => {
    if (!stopping) {
      console.error('The local API stopped. Expo is shutting down because the app cannot reach its account service.');
      stopChildren(code || 1);
    }
  });

  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline && !stopping) {
    if (await isBackendReady()) break;
    if (backend.exitCode !== null) break;
    await new Promise((resolveWait) => setTimeout(resolveWait, 200));
  }
  if (stopping) process.exit(process.exitCode || 1);
  if (!(await isBackendReady())) {
    console.error(`The local API did not become ready at ${healthUrl}. Check the backend startup message above.`);
    stopChildren(1);
    process.exit(1);
  }
} else {
  console.log(`Using e-Barangay API ${expectedBackendBuild} on port ${port} (bound to all interfaces).`);
}

const openingAndroidEmulator = process.argv.slice(2).includes('--android');
const expoEnv = {
  ...process.env,
  EXPO_PUBLIC_AUTH_API_PORT: process.env.EXPO_PUBLIC_AUTH_API_PORT || String(port),
  ...(openingAndroidEmulator && !process.env.REACT_NATIVE_PACKAGER_HOSTNAME
    ? { REACT_NATIVE_PACKAGER_HOSTNAME: '10.0.2.2' }
    : {}),
};
expo = spawn(process.execPath, [expoCliPath, 'start', '--port', String(metroPort), ...process.argv.slice(2)], { cwd: projectRoot, env: expoEnv, stdio: 'inherit' });
expo.once('error', (error) => {
  console.error(`Unable to start Expo: ${error.message}`);
  stopChildren(1);
});
expo.once('exit', (code) => stopChildren(code || 0));
