const { spawnSync } = require('node:child_process');
const adb = `${process.env.LOCALAPPDATA}\\Android\\Sdk\\platform-tools\\adb.exe`;
const request = 'GET /health HTTP/1.0\r\nHost: 10.0.2.2\r\nConnection: close\r\n\r\n';
const result = spawnSync(adb, ['shell', 'toybox', 'nc', '-q', '1', '-w', '3', '10.0.2.2', '3000'], { input: request, encoding: 'utf8' });
process.stdout.write(result.stdout || '');
process.stderr.write(result.stderr || '');
process.exitCode = result.status || 0;
