import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ClientSession, StreamChunk, StreamState } from './chat-types';

const STREAM_TEXT = `In the old harbor town where the river bent around slate roofs and weathered cranes, people said the bells told the truth before anyone else dared to speak it. On fog-heavy mornings the docks woke in layers: rope first, then gulls, then footsteps, then voices bargaining over fish still shining with night water. Eli crossed those docks every dawn with a notebook in his coat and a brass watch that had stopped years ago at ten past four. He kept winding it anyway, not to make it run, but to remember that care could outlive function. His mother had taught him that.

When the first autumn storm rolled in, it took the eastern pier and three stories from the warehouse district. It took names from ledgers and lanterns from doors. It took confidence from men who had never before looked small in the rain. Yet by noon the baker was handing bread through a broken window, the tailor had a line of soaked neighbors waiting for dry sleeves, and schoolchildren were ferrying blankets in wheelbarrows like tiny, determined captains. Eli wrote everything down. Not because tragedy needed witness, he thought, but because repair deserved memory.

At city hall, maps were spread over long tables and held flat with chipped mugs. Councillors argued over budgets, engineers argued over tides, and everyone argued over time. Rebuild quickly, said one side. Rebuild correctly, said the other. Eli watched as old grievances rose like steam from wet coats. Then Mara, the quiet bridge inspector no one noticed until beams failed, placed a single rusted bolt in the center of the room. This came from the west span, she said. We can debate tomorrow, but tonight this is what holds us together: honest measurements, shared labor, and no pretending.

That night volunteers strung temporary lights from balcony to balcony. The glow turned puddles into mirrors and made damaged facades look briefly ceremonial, as if the town had decided to host itself despite the wreckage. Eli sat on the courthouse steps and listened to the bells. They were out of tune, likely from wind stress, and struck a wavering chord that sounded like both warning and welcome. He wrote: resilience is not a posture, it is a sequence.

Days became routines. Teams marked unsafe walls with blue paint. Cafes became charging stations. The library, dry and stubborn, became command central, childcare, and rumor control all at once. A retired radio operator taught teenagers how to log requests clearly. A carpenter with one good knee taught office workers how to brace frames. A florist started pinning daily gratitude cards to a board beside the bus stop, and by the second week there were more cards than nails.

When outside contractors arrived, they brought drones, polished boots, and promises measured in quarters and milestones. They were useful, mostly. They were also impatient with the town's slow meetings where everyone spoke, including those with shaking hands. Eli noticed that every time a contractor said efficient, someone local said durable. Every time someone said deliverables, Mara said drainage. On the third Tuesday she led a midnight walk through alleyways no plan had mentioned and showed where floodwater actually went. By morning, three blueprints had changed.

In early winter the first rebuilt pier reopened. No ribbon, no speeches, just workers stepping onto new planks and testing weight with habitual caution. The bells rang clear for the first time since the storm. Eli checked his stopped watch, smiled at the old, impossible ten past four, and wrote one final line before closing the notebook: a town survives when enough people choose to be responsible for things they do not personally own.`;

const STREAM_WORDS = STREAM_TEXT.split(/\s+/);
const WORDS_PER_SECOND = 5;
const TICK_MS = 1000 / WORDS_PER_SECOND;

@Injectable()
export class ChatStreamService {
  private readonly sessions = new Map<string, ClientSession>();

  getOrCreateSession(clientId: string): ClientSession {
    let session = this.sessions.get(clientId);
    if (!session) {
      session = {
        clientId,
        activeStreamId: null,
        streams: new Map<string, StreamState>(),
      };
      this.sessions.set(clientId, session);
    }
    return session;
  }

  startStream(clientId: string, prompt: string): StreamState {
    const session = this.getOrCreateSession(clientId);
    this.cancelActiveStream(clientId);

    const streamId = randomUUID();
    const state: StreamState = {
      streamId,
      prompt,
      startedAt: new Date().toISOString(),
      status: 'streaming',
      nextWordIndex: 0,
      chunks: [],
      timer: null,
    };

    session.streams.set(streamId, state);
    session.activeStreamId = streamId;
    return state;
  }

  createNextChunk(state: StreamState): StreamChunk | null {
    if (state.status !== 'streaming') {
      return null;
    }

    if (state.nextWordIndex >= STREAM_WORDS.length) {
      state.status = 'completed';
      return null;
    }

    const currentWord = STREAM_WORDS[state.nextWordIndex] ?? '';
    const isLastWord = state.nextWordIndex === STREAM_WORDS.length - 1;
    state.nextWordIndex += 1;

    const chunk: StreamChunk = {
      seq: state.chunks.length + 1,
      text: isLastWord ? currentWord : `${currentWord} `,
      isFinal: isLastWord,
    };
    state.chunks.push(chunk);

    if (isLastWord) {
      state.status = 'completed';
    }

    return chunk;
  }

  getReplayChunks(
    clientId: string,
    streamId: string,
    lastReceivedSeq: number,
  ): StreamChunk[] {
    const state = this.getStream(clientId, streamId);
    if (!state) {
      return [];
    }

    return state.chunks.filter((chunk) => chunk.seq > lastReceivedSeq);
  }

  getStream(clientId: string, streamId: string): StreamState | null {
    const session = this.sessions.get(clientId);
    if (!session) {
      return null;
    }
    return session.streams.get(streamId) ?? null;
  }

  getActiveStream(clientId: string): StreamState | null {
    const session = this.sessions.get(clientId);
    if (!session?.activeStreamId) {
      return null;
    }
    return session.streams.get(session.activeStreamId) ?? null;
  }

  setTimer(state: StreamState, timer: NodeJS.Timeout): void {
    state.timer = timer;
  }

  clearTimer(state: StreamState): void {
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
  }

  cancelStream(clientId: string, streamId: string): StreamState | null {
    const state = this.getStream(clientId, streamId);
    if (!state) {
      return null;
    }

    this.clearTimer(state);
    if (state.status === 'streaming') {
      state.status = 'cancelled';
    }

    const session = this.getOrCreateSession(clientId);
    if (session.activeStreamId === streamId) {
      session.activeStreamId = null;
    }

    return state;
  }

  cancelActiveStream(clientId: string): StreamState | null {
    const active = this.getActiveStream(clientId);
    if (!active) {
      return null;
    }
    return this.cancelStream(clientId, active.streamId);
  }

  completeStream(clientId: string, streamId: string): void {
    const state = this.getStream(clientId, streamId);
    if (!state) {
      return;
    }

    this.clearTimer(state);
    state.status = 'completed';
    const session = this.getOrCreateSession(clientId);
    if (session.activeStreamId === streamId) {
      session.activeStreamId = null;
    }
  }

  isStreaming(clientId: string, streamId: string): boolean {
    const stream = this.getStream(clientId, streamId);
    return !!stream && stream.status === 'streaming';
  }

  getTickMs(): number {
    return TICK_MS;
  }
}
