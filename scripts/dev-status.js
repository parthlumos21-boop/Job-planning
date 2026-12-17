const fs = require('fs');
const net = require('net');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const pidFile = path.join(rootDir, '.pids', 'dev.json');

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

async function main() {
  const [serverUp, clientUp] = await Promise.all([
    isPortOpen(8000),
    isPortOpen(5174),
  ]);

  let data = {};
  if (fs.existsSync(pidFile)) {
    try {
      data = JSON.parse(fs.readFileSync(pidFile, 'utf8')) || {};
    } catch {
      data = {};
    }
  }

  console.log(`Backend  (port 8000): ${serverUp ? 'RUNNING' : 'STOPPED'}${data.serverPid ? ` (PID: ${data.serverPid})` : ''}`);
  console.log(`Frontend (port 5174): ${clientUp ? 'RUNNING' : 'STOPPED'}${data.clientPid ? ` (PID: ${data.clientPid})` : ''}`);
  if (data.startedAt) {
    console.log(`Last started: ${data.startedAt}`);
  }
  console.log('Logs: logs/server.log & logs/client.log');
}

main();
