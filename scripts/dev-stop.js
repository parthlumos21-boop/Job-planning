const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const pidFile = path.join(rootDir, '.pids', 'dev.json');
const isWin = process.platform === 'win32';

function killPid(pid, label) {
  if (!pid) return;
  try {
    if (isWin) {
      const res = spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'pipe' });
      if (res.status === 0) {
        console.log(`[dev:stop] Stopped ${label} (PID: ${pid}).`);
      } else {
        console.log(`[dev:stop] ${label} (PID: ${pid}) was not running.`);
      }
    } else {
      process.kill(-pid, 'SIGTERM');
      console.log(`[dev:stop] Stopped ${label} (PID: ${pid}).`);
    }
  } catch {
    console.log(`[dev:stop] ${label} (PID: ${pid}) was not running.`);
  }
}

if (!fs.existsSync(pidFile)) {
  console.log('[dev:stop] No .pids/dev.json found. Nothing tracked to stop.');
  process.exit(0);
}

let data = {};
try {
  data = JSON.parse(fs.readFileSync(pidFile, 'utf8')) || {};
} catch {
  data = {};
}

killPid(data.serverPid, 'Backend (server-py)');
killPid(data.clientPid, 'Frontend (client)');

try {
  fs.unlinkSync(pidFile);
} catch {
  // ignore
}
