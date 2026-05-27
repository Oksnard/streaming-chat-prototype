import { io } from 'socket.io-client';

const SERVER_URL = process.env.SERVER_URL ?? 'http://localhost:4010';
const CLIENT_ID = 'smoke-test-client';

async function run() {
  const socket = io(SERVER_URL, {
    transports: ['websocket'],
    auth: { clientId: CLIENT_ID },
    reconnection: false,
  });

  let streamId = null;
  let chunks = 0;
  let cancelled = false;

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Smoke test timeout')), 15000);

    socket.on('connect', () => {
      console.log('[smoke] connected');
      socket.emit('chat:start', { prompt: 'hello from smoke test' });
    });

    socket.on('chat:started', (payload) => {
      streamId = payload.streamId;
      console.log('[smoke] stream started', streamId);
    });

    socket.on('chat:chunk', () => {
      chunks += 1;
      if (chunks === 5 && streamId && !cancelled) {
        cancelled = true;
        console.log('[smoke] cancelling stream');
        socket.emit('chat:cancel', { streamId });
      }
    });

    socket.on('chat:cancelled', () => {
      console.log('[smoke] cancelled successfully');
      socket.disconnect();
    });

    socket.on('disconnect', () => {
      clearTimeout(timeout);
      resolve();
    });

    socket.on('connect_error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });

  if (chunks < 3) {
    throw new Error(`Expected at least 3 chunks, got ${chunks}`);
  }

  console.log('[smoke] passed');
}

run().catch((error) => {
  console.error('[smoke] failed', error);
  process.exit(1);
});
