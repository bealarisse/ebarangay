const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const backendPath = join(__dirname, 'server.cjs');

async function unusedPort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function request(baseUrl, path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { response, data: await response.json() };
}

test('admin event creation persists reminder options and publishes the saved event to residents', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'ebarangay-events-'));
  const port = await unusedPort();
  const databasePath = join(directory, 'auth.sqlite');
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [backendPath], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', AUTH_DB_PATH: databasePath, AUTH_UPLOAD_DIR: join(directory, 'private-ids'), AUTH_DEMO_ACCOUNTS: 'true' },
    stdio: 'ignore',
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([new Promise((resolve) => child.once('exit', resolve)), new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
    try { rmSync(directory, { recursive: true, force: true }); } catch {}
  });

  let ready = false;
  const deadline = Date.now() + 10_000;
  while (!ready && Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Backend exited before ready (code ${child.exitCode}).`);
    try { ready = (await fetch(`${baseUrl}/health`)).ok; } catch {}
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(ready, true, 'backend becomes ready');

  const login = await request(baseUrl, '/auth/login', { method: 'POST', body: { email: 'admin@gmail.com', password: 'admin123' } });
  assert.equal(login.response.status, 200);
  const event = {
    title: 'Community Health Day', description: 'Free health checks for residents.', category: 'Health Programs',
    date: '2027-02-12', time: '9:30\u202fAM', location: 'Barangay Hall', timeZone: 'Asia/Manila',
    reminderSettings: { enabled: true, schedules: ['1-day', '30-minutes', '1-hour'] }, status: 'Active',
  };
  const created = await request(baseUrl, '/admin/events', { method: 'POST', token: login.data.token, body: event });
  assert.equal(created.response.status, 201, JSON.stringify(created.data));
  assert.deepEqual(created.data.event.reminderSettings, event.reminderSettings);
  assert.equal(created.data.event.time, '9:30 AM');

  const database = new DatabaseSync(databasePath);
  const stored = database.prepare('SELECT title,description,category,event_date,event_time,location,time_zone,reminder_enabled,reminder_schedules,status FROM community_events WHERE id=?').get(created.data.event.id);
  assert.deepEqual({ ...stored }, {
    title: event.title, description: event.description, category: event.category, event_date: event.date,
    event_time: '9:30 AM', location: event.location, time_zone: event.timeZone, reminder_enabled: 1,
    reminder_schedules: JSON.stringify(event.reminderSettings.schedules), status: 'Active',
  });
  database.close();

  const residentList = await request(baseUrl, '/events');
  assert.equal(residentList.response.status, 200);
  assert.deepEqual(residentList.data.events.find((item) => item.id === created.data.event.id), created.data.event);

  const updated = await request(baseUrl, `/admin/events/${created.data.event.id}`, {
    method: 'PATCH', token: login.data.token,
    body: { ...event, time: '10:15\u202fAM' },
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.data.event.id, created.data.event.id);
  assert.equal(updated.data.event.time, '10:15 AM');

  // An already-installed native app still sends these IDs from its bundled
  // form. Keep that production request contract working through API updates.
  const legacyEvent = {
    ...event, title: 'Legacy app reminder IDs',
    reminderSettings: { enabled: true, schedules: ['day-before', 'event-day', 'hour-before'] },
  };
  const legacyCreated = await request(baseUrl, '/admin/events', { method: 'POST', token: login.data.token, body: legacyEvent });
  assert.equal(legacyCreated.response.status, 201, JSON.stringify(legacyCreated.data));
  assert.deepEqual(legacyCreated.data.event.reminderSettings, legacyEvent.reminderSettings);
  const legacyStored = new DatabaseSync(databasePath);
  assert.deepEqual(JSON.parse(legacyStored.prepare('SELECT reminder_schedules FROM community_events WHERE id=?').get(legacyCreated.data.event.id).reminder_schedules), legacyEvent.reminderSettings.schedules);
  legacyStored.close();

  const noReminderEvent = { ...event, title: 'Event with reminders disabled', reminderSettings: { enabled: false, schedules: [] } };
  const noReminderCreated = await request(baseUrl, '/admin/events', { method: 'POST', token: login.data.token, body: noReminderEvent });
  assert.equal(noReminderCreated.response.status, 201, JSON.stringify(noReminderCreated.data));
  assert.deepEqual(noReminderCreated.data.event.reminderSettings, noReminderEvent.reminderSettings);
  const noReminderDatabase = new DatabaseSync(databasePath);
  const noReminderStored = noReminderDatabase.prepare('SELECT reminder_enabled,reminder_schedules,status FROM community_events WHERE id=?').get(noReminderCreated.data.event.id);
  assert.deepEqual({ ...noReminderStored }, { reminder_enabled: 0, reminder_schedules: '[]', status: 'Active' });
  noReminderDatabase.close();
});
