import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { TelegramClient } from './telegram.client';
import {
  TelegramMessageReceivedAction,
  TelegramSendMessageReaction,
} from './telegram.nodes';

/** Registers the Telegram node types. The bot token comes from TELEGRAM_BOT_TOKEN. */
@Module({
  imports: [ConfigModule],
  providers: [
    TelegramClient,
    TelegramMessageReceivedAction,
    TelegramSendMessageReaction,
  ],
  exports: [TelegramClient],
})
export class TelegramModule implements OnModuleInit {
  constructor(
    private readonly registry: NodeRegistry,
    private readonly messageReceived: TelegramMessageReceivedAction,
    private readonly sendMessage: TelegramSendMessageReaction,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.messageReceived);
    this.registry.register(this.sendMessage);
  }
}
