const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const logsDir = path.join(rootDir, 'logs');
const pidsDir = path.join(rootDir, '.pids');
const pidFile = path.join(pidsDir, 'dev.json');

fs.mkdirSync(logsDir, { recursive: true });
fs.mkdirSync(pidsDir, { recursive: true });

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(500);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

function spawnDetached(command, args, cwd, logFile) {
  const outFd = fs.openSync(logFile, 'a');
  const errFd = fs.openSync(logFile, 'a');
  const child = spawn(command, args, {
    cwd,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', outFd, errFd],
  });
  child.unref();
  fs.closeSync(outFd);
  fs.closeSync(errFd);
  return child.pid;
}

async function main() {
  let existing = {};
  if (fs.existsSync(pidFile)) {
    try {
      existing = JSON.parse(fs.readFileSync(pidFile, 'utf8')) || {};
    } catch {
      existing = {};
    }
  }

  const serverRunning = await isPortOpen(8000);
  const clientRunning = await isPortOpen(5174);

  const serverLog = path.join(logsDir, 'server.log');
  const clientLog = path.join(logsDir, 'client.log');

  let serverPid = existing.serverPid || null;
  if (serverRunning) {
    console.log('[dev:bg] Backend (server-py) is already running on port 8000.');
  } else {
    serverPid = spawnDetached(
      process.execPath,
      [path.join(rootDir, 'scripts', 'start-server.js')],
      rootDir,
      serverLog
    );
    console.log(`[dev:bg] Started Backend (server-py) in background (PID: ${serverPid}).`);
  }

  let clientPid = existing.clientPid || null;
  if (clientRunning) {
    console.log('[dev:bg] Frontend (client) is already running on port 5174.');
  } else {
    const viteBin = path.join(rootDir, 'client', 'node_modules', 'vite', 'bin', 'vite.js');
    clientPid = spawnDetached(
      process.execPath,
      [viteBin],
      path.join(rootDir, 'client'),
      clientLog
    );
    console.log(`[dev:bg] Started Frontend (client) in background (PID: ${clientPid}).`);
  }

  fs.writeFileSync(
    pidFile,
    JSON.stringify(
      {
        serverPid,
        clientPid,
        startedAt: new Date().toISOString(),
        serverLog,
        clientLog,
      },
      null,
      2
    )
  );

  console.log('[dev:bg] Logs: logs/server.log & logs/client.log');
  console.log('[dev:bg] You can close this terminal now; servers will keep running.');
  console.log('[dev:bg] Use "npm run dev:status" to check or "npm run dev:stop" to stop.');
}

main().catch((err) => {
  console.error('[dev:bg] Failed to start background servers:', err);
  process.exit(1);
});
