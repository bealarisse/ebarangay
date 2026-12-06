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
  return { response, data: await response.json().catch(() => ({})) };
}

test('published event announcements appear once in the resident calendar and track edits and publication status', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'ebarangay-announcement-calendar-'));
  const port = await unusedPort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [backendPath], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', AUTH_DB_PATH: join(directory, 'auth.sqlite'), AUTH_UPLOAD_DIR: join(directory, 'private-ids'), AUTH_DEMO_ACCOUNTS: 'true' },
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
  assert.equal(ready, true, 'backend becomes ready and applies the additive schema migration');

  const login = await request(baseUrl, '/auth/login', { method: 'POST', body: { email: 'admin@gmail.com', password: 'admin123' } });
  assert.equal(login.response.status, 200);
  const token = login.data.token;
  const residentLogin = await request(baseUrl, '/auth/login', { method: 'POST', body: { email: 'resident@gmail.com', password: 'resident123' } });
  assert.equal(residentLogin.response.status, 200);
  const residentToken = residentLogin.data.token;
  const announcementImage = `data:image/jpeg;base64,${'A'.repeat(190_000)}`;
  const draft = await request(baseUrl, '/admin/announcements', {
    method: 'POST', token,
    body: {
      title: 'Summer clean-up day', description: 'Meet at the barangay hall for the neighborhood clean-up.',
      category: 'Community Activities', date: 'June 1, 2027', imageUri: announcementImage, emergency: false, status: 'Draft',
      calendarEvent: true, eventDate: '2027-06-20', eventTime: '8:30\u202fAM', eventLocation: 'Barangay Hall', eventCategory: 'Clean-up Drives',
    },
  });
  assert.equal(draft.response.status, 201, JSON.stringify(draft.data));
  const database = new DatabaseSync(join(directory, 'auth.sqlite'));
  const storedAnnouncement = database.prepare('SELECT calendar_event,event_date,event_time,event_location,event_category,status FROM announcements WHERE id=?').get(draft.data.announcement.id);
  assert.deepEqual({ ...storedAnnouncement }, { calendar_event: 1, event_date: '2027-06-20', event_time: '8:30 AM', event_location: 'Barangay Hall', event_category: 'Clean-up Drives', status: 'Draft' });
  assert.equal(draft.data.announcement.imageUri, announcementImage);
  let adminAnnouncements = await request(baseUrl, '/admin/announcements', { token });
  assert.equal(adminAnnouncements.data.announcements.find((item) => item.id === draft.data.announcement.id).status, 'Draft');
  const draftEvents = await request(baseUrl, '/events');
  assert.equal(draftEvents.data.events.some((event) => event.sourceAnnouncementId === draft.data.announcement.id), false);
  const publicDrafts = await request(baseUrl, '/announcements', { token: residentToken });
  assert.equal(publicDrafts.data.announcements.some((item) => item.id === draft.data.announcement.id), false);

  const publish = () => request(baseUrl, `/admin/announcements/${draft.data.announcement.id}/status`, { method: 'POST', token, body: { status: 'Published' } });
  assert.equal((await publish()).response.status, 200);
  let publicAnnouncements = await request(baseUrl, '/announcements', { token: residentToken });
  const residentEventAnnouncement = publicAnnouncements.data.announcements.find((item) => item.id === draft.data.announcement.id);
  assert.ok(residentEventAnnouncement);
  assert.deepEqual({ title: residentEventAnnouncement.title, description: residentEventAnnouncement.description, category: residentEventAnnouncement.category, date: residentEventAnnouncement.date, eventDate: residentEventAnnouncement.eventDate, eventTime: residentEventAnnouncement.eventTime, eventLocation: residentEventAnnouncement.eventLocation, imageUri: residentEventAnnouncement.imageUri }, {
    title: 'Summer clean-up day', description: 'Meet at the barangay hall for the neighborhood clean-up.', category: 'Community Activities', date: 'June 1, 2027', eventDate: '2027-06-20', eventTime: '8:30 AM', eventLocation: 'Barangay Hall', imageUri: announcementImage,
  });
  let calendar = await request(baseUrl, '/events');
  let projected = calendar.data.events.filter((event) => event.sourceAnnouncementId === draft.data.announcement.id);
  assert.equal(projected.length, 1);
  assert.deepEqual({ title: projected[0].title, description: projected[0].description, date: projected[0].date, time: projected[0].time, location: projected[0].location, category: projected[0].category, status: projected[0].status }, {
    title: 'Summer clean-up day', description: 'Meet at the barangay hall for the neighborhood clean-up.', date: '2027-06-20', time: '8:30 AM', location: 'Barangay Hall', category: 'Clean-up Drives', status: 'Active',
  });

  let adminEvents = await request(baseUrl, '/admin/events', { token });
  let adminProjected = adminEvents.data.events.filter((event) => event.sourceAnnouncementId === draft.data.announcement.id);
  assert.equal(adminProjected.length, 1, 'published calendar announcement is present once in Admin Manage Events');
  assert.deepEqual({ id: adminProjected[0].id, title: adminProjected[0].title, date: adminProjected[0].date, time: adminProjected[0].time, location: adminProjected[0].location, category: adminProjected[0].category, status: adminProjected[0].status }, {
    id: `announcement-${draft.data.announcement.id}`, title: 'Summer clean-up day', date: '2027-06-20', time: '8:30 AM', location: 'Barangay Hall', category: 'Clean-up Drives', status: 'Active',
  });
  assert.equal((await request(baseUrl, '/admin/events', { token })).data.events.filter((event) => event.sourceAnnouncementId === draft.data.announcement.id).length, 1, 'Admin refresh retains one projected announcement event');
  assert.equal((await request(baseUrl, '/events')).data.events.filter((event) => event.sourceAnnouncementId === draft.data.announcement.id).length, 1, 'resident refresh retains one projected announcement event');

  assert.equal((await publish()).response.status, 200);
  calendar = await request(baseUrl, '/events');
  assert.equal(calendar.data.events.filter((event) => event.sourceAnnouncementId === draft.data.announcement.id).length, 1);

  const edit = await request(baseUrl, `/admin/announcements/${draft.data.announcement.id}`, {
    method: 'PATCH', token,
    body: { title: 'Updated clean-up day', description: 'Updated meeting details.', calendarEvent: true, eventDate: '2027-06-21', eventTime: '9:00 AM', eventLocation: 'North gate', eventCategory: 'Community Activities' },
  });
  assert.equal(edit.response.status, 200);
  calendar = await request(baseUrl, '/events');
  projected = calendar.data.events.filter((event) => event.sourceAnnouncementId === draft.data.announcement.id);
  assert.equal(projected.length, 1);
  assert.deepEqual({ title: projected[0].title, description: projected[0].description, date: projected[0].date, time: projected[0].time, location: projected[0].location, category: projected[0].category }, {
    title: 'Updated clean-up day', description: 'Updated meeting details.', date: '2027-06-21', time: '9:00 AM', location: 'North gate', category: 'Community Activities',
  });

  const unpublish = await request(baseUrl, `/admin/announcements/${draft.data.announcement.id}/status`, { method: 'POST', token, body: { status: 'Draft' } });
  assert.equal(unpublish.response.status, 200);
  calendar = await request(baseUrl, '/events');
  assert.equal(calendar.data.events.some((event) => event.sourceAnnouncementId === draft.data.announcement.id), false);
  adminEvents = await request(baseUrl, '/admin/events', { token });
  assert.equal(adminEvents.data.events.some((event) => event.sourceAnnouncementId === draft.data.announcement.id), false, 'unpublished announcement is removed from Admin Manage Events');
  publicAnnouncements = await request(baseUrl, '/announcements', { token: residentToken });
  assert.equal(publicAnnouncements.data.announcements.some((item) => item.id === draft.data.announcement.id), false);

  const published = await request(baseUrl, '/admin/announcements', {
    method: 'POST', token,
    body: {
      title: 'Published announcement', description: 'Visible to residents after publishing.',
      category: 'General Announcements', date: '2027-06-02', imageUri: '', emergency: false, status: 'Published',
      calendarEvent: false, eventDate: '', eventTime: '', eventLocation: '', eventCategory: '',
    },
  });
  assert.equal(published.response.status, 201, JSON.stringify(published.data));
  assert.equal(published.data.announcement.status, 'Published');
  assert.equal((await request(baseUrl, '/admin/events', { token })).data.events.some((event) => event.sourceAnnouncementId === published.data.announcement.id), false, 'calendar visibility disabled keeps announcement out of Admin Manage Events');
  assert.equal((await request(baseUrl, '/events')).data.events.some((event) => event.sourceAnnouncementId === published.data.announcement.id), false, 'calendar visibility disabled keeps announcement out of resident calendar');
  adminAnnouncements = await request(baseUrl, '/admin/announcements', { token });
  assert.equal(adminAnnouncements.data.announcements.find((item) => item.id === published.data.announcement.id).status, 'Published');
  publicAnnouncements = await request(baseUrl, '/announcements', { token: residentToken });
  assert.deepEqual(publicAnnouncements.data.announcements.find((item) => item.id === published.data.announcement.id), published.data.announcement);
  database.close();
});
