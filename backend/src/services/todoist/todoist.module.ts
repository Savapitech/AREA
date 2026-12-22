import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { OauthModule } from '../../oauth/oauth.module';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildTodoistOAuthProvider } from './todoist';
import { TodoistClient } from './todoist.client';
import {
  TodoistTaskCompletedAction,
  TodoistTaskCreatedAction,
  TodoistCompleteTaskReaction,
  TodoistCreateTaskReaction,
} from './todoist.nodes';

/** Registers the Todoist nodes types and OAuth provider and exposes the API client. */
@Module({
  imports: [ConfigModule, OauthModule],
  providers: [
    TodoistClient,
    TodoistTaskCreatedAction,
    TodoistTaskCompletedAction,
    TodoistCreateTaskReaction,
    TodoistCompleteTaskReaction,
  ],
  exports: [TodoistClient],
})
export class TodoistModule implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
    private readonly oauthProviderRegistry: OAuthProviderRegistry,
    private readonly registry: NodeRegistry,
    private readonly taskCreated: TodoistTaskCreatedAction,
    private readonly taskCompleted: TodoistTaskCompletedAction,
    private readonly createTask: TodoistCreateTaskReaction,
    private readonly completeTask: TodoistCompleteTaskReaction,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.taskCreated);
    this.registry.register(this.taskCompleted);
    this.registry.register(this.createTask);
    this.registry.register(this.completeTask);
    const oauthProvider = buildTodoistOAuthProvider(this.config);

    if (oauthProvider) {
      this.oauthProviderRegistry.register(oauthProvider);
    } else {
      this.oauthProviderRegistry.markUnavailable('todoist');
    }
  }
}
