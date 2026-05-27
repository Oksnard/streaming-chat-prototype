import { Module } from '@nestjs/common';
import { ChatGateway } from './chat.gateway';
import { ChatStreamService } from './chat-stream.service';

@Module({
  imports: [],
  controllers: [],
  providers: [ChatGateway, ChatStreamService],
})
export class AppModule {}
