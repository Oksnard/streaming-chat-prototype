import { ChatStreamService } from './chat-stream.service';

describe('ChatStreamService', () => {
  let service: ChatStreamService;

  beforeEach(() => {
    service = new ChatStreamService();
  });

  it('streams words one by one', () => {
    const stream = service.startStream('client-1', 'hello');
    const first = service.createNextChunk(stream);
    const second = service.createNextChunk(stream);

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(first?.seq).toBe(1);
    expect(second?.seq).toBe(2);
    expect(stream.nextWordIndex).toBe(2);
  });

  it('cancels active stream', () => {
    const stream = service.startStream('client-1', 'hello');
    service.createNextChunk(stream);

    const cancelled = service.cancelStream('client-1', stream.streamId);
    expect(cancelled?.status).toBe('cancelled');
    expect(service.getActiveStream('client-1')).toBeNull();
  });

  it('replays only missing chunks', () => {
    const stream = service.startStream('client-1', 'hello');
    service.createNextChunk(stream);
    service.createNextChunk(stream);
    service.createNextChunk(stream);

    const replay = service.getReplayChunks('client-1', stream.streamId, 1);
    expect(replay.map((chunk) => chunk.seq)).toEqual([2, 3]);
  });
});
