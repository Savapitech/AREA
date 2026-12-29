import { Module, OnModuleInit } from '@nestjs/common';
import { OauthModule } from '../../oauth/oauth.module';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { GmailModule } from '../gmail/gmail.module';
import { GoogleCalendarClient } from './google-calendar.client';
import {
  GoogleCalendarEventStartingSoonAction,
  GoogleCalendarEventCreatedAction,
  GoogleCalendarCreateEventReaction,
} from './google-calendar.nodes';

/**
 * Registers Google Calendar actions and reactions.
 */
@Module({
  imports: [OauthModule, GmailModule],
  providers: [
    GoogleCalendarClient,
    GoogleCalendarEventStartingSoonAction,
    GoogleCalendarEventCreatedAction,
    GoogleCalendarCreateEventReaction,
  ],
})
export class GoogleCalendarModule implements OnModuleInit {
  constructor(
    private readonly registry: NodeRegistry,
    private readonly eventStartingSoon: GoogleCalendarEventStartingSoonAction,
    private readonly eventCreated: GoogleCalendarEventCreatedAction,
    private readonly createEvent: GoogleCalendarCreateEventReaction,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.eventStartingSoon);
    this.registry.register(this.eventCreated);
    this.registry.register(this.createEvent);
  }
}
