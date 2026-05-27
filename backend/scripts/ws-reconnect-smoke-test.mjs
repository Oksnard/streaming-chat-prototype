import { io } from 'socket.io-client';

const SERVER_URL = process.env.SERVER_URL ?? 'http://localhost:4010';
const CLIENT_ID = 'reconnect-smoke-client';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  let streamId = null;
  let lastSeq = 0;
  let chunksBeforeDisconnect = 0;

  const socket = io(SERVER_URL, {
    transports: ['websocket'],
    auth: { clientId: CLIENT_ID },
    query: { clientId: CLIENT_ID },
    reconnection: false,
  });

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Initial connect timeout')), 10000);
    socket.on('connect', () => {
      clearTimeout(timeout);
      resolve();
    });
    socket.on('connect_error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });

  socket.emit('chat:start', { prompt: 'reconnect test' });

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Start timeout')), 10000);
    socket.on('chat:started', (payload) => {
      streamId = payload.streamId;
      clearTimeout(timeout);
      resolve();
    });
  });

  await new Promise((resolve) => {
    socket.on('chat:chunk', (payload) => {
      lastSeq = Math.max(lastSeq, payload.seq);
      chunksBeforeDisconnect += 1;
      if (chunksBeforeDisconnect >= 8) {
        resolve();
      }
    });
  });

  socket.disconnect();

  await sleep(1200);

  const socket2 = io(SERVER_URL, {
    transports: ['websocket'],
    auth: { clientId: CLIENT_ID },
    query: { clientId: CLIENT_ID },
    reconnection: false,
  });

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Reconnect timeout')), 10000);
    socket2.on('connect', () => {
      clearTimeout(timeout);
      resolve();
    });
    socket2.on('connect_error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });

  let replayCount = 0;
  let liveAfterResume = 0;

  socket2.on('chat:chunk', (payload) => {
    if (payload.replay) replayCount += 1;
    else liveAfterResume += 1;
    lastSeq = Math.max(lastSeq, payload.seq);
  });

  socket2.emit('chat:resume', {
    streamId,
    lastReceivedSeq: lastSeq,
  });

  await sleep(2500);

  socket2.disconnect();

  if (replayCount < 1) {
    throw new Error(`Expected replay chunks, got ${replayCount}`);
  }
  if (liveAfterResume < 1) {
    throw new Error(`Expected live chunks after resume, got ${liveAfterResume}`);
  }

  console.log('[reconnect-smoke] passed', {
    chunksBeforeDisconnect,
    replayCount,
    liveAfterResume,
    lastSeq,
  });
}

run().catch((error) => {
  console.error('[reconnect-smoke] failed', error);
  process.exit(1);
});
