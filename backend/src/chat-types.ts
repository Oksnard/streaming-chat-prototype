export type StreamStatus = 'streaming' | 'completed' | 'cancelled';

export interface StreamChunk {
  seq: number;
  text: string;
  isFinal: boolean;
}

export interface StreamState {
  streamId: string;
  prompt: string;
  startedAt: string;
  status: StreamStatus;
  nextWordIndex: number;
  chunks: StreamChunk[];
  timer: NodeJS.Timeout | null;
}

export interface ClientSession {
  clientId: string;
  activeStreamId: string | null;
  streams: Map<string, StreamState>;
}
