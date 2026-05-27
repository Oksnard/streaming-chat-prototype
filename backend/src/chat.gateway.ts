import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { ChatStreamService } from './chat-stream.service';

interface StartMessagePayload {
  prompt: string;
}

interface ResumePayload {
  streamId: string;
  lastReceivedSeq: number;
}

interface CancelPayload {
  streamId?: string;
}

interface SocketData {
  clientId?: string;
}

type ClientSocket = Socket<any, any, any, SocketData>;

@WebSocketGateway({
  cors: {
    origin: '*',
  },
  connectionStateRecovery: {
    maxDisconnectionDuration: 2 * 60 * 1000,
    skipMiddlewares: true,
  },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(private readonly streamService: ChatStreamService) {}

  handleConnection(client: ClientSocket): void {
    const clientId = this.resolveClientId(client);
    client.data.clientId = clientId;
    void client.join(this.room(clientId));

    const activeStream = this.streamService.getActiveStream(clientId);
    client.emit('session_state', {
      clientId,
      recovered: client.recovered ?? false,
      activeStream: activeStream
        ? {
            streamId: activeStream.streamId,
            status: activeStream.status,
            nextSeq: activeStream.chunks.length + 1,
            totalDelivered: activeStream.chunks.length,
          }
        : null,
    });
  }

  handleDisconnect(client: ClientSocket): void {
    const clientId = client.data.clientId;
    if (!clientId) {
      return;
    }
  }

  @SubscribeMessage('chat:start')
  onStart(
    @ConnectedSocket() client: ClientSocket,
    @MessageBody() payload: StartMessagePayload,
  ): void {
    const clientId = this.resolveClientId(client);
    const prompt = payload?.prompt?.trim() ?? '';
    const state = this.streamService.startStream(clientId, prompt);

    client.emit('chat:started', {
      streamId: state.streamId,
      startedAt: state.startedAt,
    });

    this.beginStreaming(clientId, state.streamId);
  }

  @SubscribeMessage('chat:cancel')
  onCancel(
    @ConnectedSocket() client: ClientSocket,
    @MessageBody() payload: CancelPayload,
  ): void {
    const clientId = this.resolveClientId(client);
    const streamId =
      payload?.streamId ??
      this.streamService.getActiveStream(clientId)?.streamId;
    if (!streamId) {
      return;
    }

    const state = this.streamService.cancelStream(clientId, streamId);
    if (!state) {
      return;
    }

    this.server.to(this.room(clientId)).emit('chat:cancelled', {
      streamId: state.streamId,
      nextSeq: state.chunks.length + 1,
    });
  }

  @SubscribeMessage('chat:resume')
  onResume(
    @ConnectedSocket() client: ClientSocket,
    @MessageBody() payload: ResumePayload,
  ): void {
    const clientId = this.resolveClientId(client);
    if (!payload?.streamId) {
      return;
    }

    const missing = this.streamService.getReplayChunks(
      clientId,
      payload.streamId,
      payload.lastReceivedSeq ?? 0,
    );

    for (const chunk of missing) {
      client.emit('chat:chunk', {
        streamId: payload.streamId,
        seq: chunk.seq,
        text: chunk.text,
        isFinal: chunk.isFinal,
        replay: true,
      });
    }

    const stream = this.streamService.getStream(clientId, payload.streamId);
    if (!stream) {
      return;
    }

    if (stream.status === 'completed') {
      client.emit('chat:complete', { streamId: stream.streamId });
      return;
    }

    if (stream.status === 'cancelled') {
      client.emit('chat:cancelled', {
        streamId: stream.streamId,
        nextSeq: stream.chunks.length + 1,
      });
      return;
    }

    this.beginStreaming(clientId, stream.streamId);
  }

  private beginStreaming(clientId: string, streamId: string): void {
    const stream = this.streamService.getStream(clientId, streamId);
    if (!stream || stream.status !== 'streaming' || stream.timer) {
      return;
    }

    const timer = setInterval(() => {
      const current = this.streamService.getStream(clientId, streamId);
      if (!current || current.status !== 'streaming') {
        if (current) {
          this.streamService.clearTimer(current);
        }
        return;
      }

      const chunk = this.streamService.createNextChunk(current);
      if (!chunk) {
        this.streamService.completeStream(clientId, streamId);
        this.server.to(this.room(clientId)).emit('chat:complete', { streamId });
        return;
      }

      this.server.to(this.room(clientId)).emit('chat:chunk', {
        streamId,
        seq: chunk.seq,
        text: chunk.text,
        isFinal: chunk.isFinal,
        replay: false,
      });

      if (chunk.isFinal) {
        this.streamService.completeStream(clientId, streamId);
        this.server.to(this.room(clientId)).emit('chat:complete', { streamId });
      }
    }, this.streamService.getTickMs());

    this.streamService.setTimer(stream, timer);
  }

  private room(clientId: string): string {
    return `session:${clientId}`;
  }

  private resolveClientId(client: ClientSocket): string {
    const fromData = client.data.clientId;
    if (fromData) {
      return fromData;
    }

    const auth =
      typeof client.handshake.auth === 'object' && client.handshake.auth
        ? (client.handshake.auth as Record<string, unknown>)
        : {};
    const authId = auth.clientId;
    if (typeof authId === 'string' && authId.trim().length > 0) {
      return authId.trim();
    }

    const queryId = client.handshake.query.clientId;
    if (typeof queryId === 'string' && queryId.trim().length > 0) {
      return queryId.trim();
    }
    if (Array.isArray(queryId) && queryId[0] && queryId[0].trim().length > 0) {
      return queryId[0].trim();
    }

    return client.id;
  }
}
