# How to contribute

This guide explains how we work on AREA, then how to extend it with a
service, an Action, a REAction or a condition. Setting up and running the
product is in the [README](README.md).

## 1. Workflow

1. Take an issue of the project board, or open one. It says what is done
   when it is closed.
2. Create a branch from an up to date `main`: `feat/<topic>`, `fix/<topic>`,
   `docs/<topic>`.
3. Commit with [Conventional Commits](https://www.conventionalcommits.org/):
   `<type>(<scope>): <description>`, for example
   `feat(github): add the issue closed action`.
   - types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`,
     `build`, `ci`, `chore`, `revert`;
   - lowercase type and scope, description not capitalized, no final dot,
     100 characters at most.

   `.github/scripts/check-commit-msg.sh "<message>"` checks a message as the
   continuous integration does.
4. Open a pull request to `main`. The ruleset of `main` requires every
   check of the continuous integration to pass and two approvals before it
   can be merged.

The continuous integration runs on every pull request: commit messages,
lint, tests and build of the server, the web client and the mobile client,
the OpenAPI contract test, the whole product started with Docker Compose,
the Trivy dependency scan and the Gitleaks secret scan. Run the same checks
before pushing:

| Part | Commands |
| ---- | -------- |
| Server | `cd backend && npm run lint && npm test && npm run build` |
| Web | `cd frontend && npm run lint && npm test && npm run build` |
| Mobile | `cd mobile && flutter analyze && flutter test` |
| Docs | `make docs` (fails on any Doxygen warning) |

Format the code before committing: `npm run format` in `backend/` and
`frontend/`, `dart format lib test` in `mobile/`.

## 2. How the catalogue works

Everything a workflow can contain is a **node type**, a class implementing
`NodeType` (`backend/src/nodes/node-type.ts`):

| Field or method | Role |
| --------------- | ---- |
| `service`, `operation` | Name of the node, `github` and `issue_opened` |
| `kind` | `action`, `condition` or `reaction` |
| `description`, `params` | What the clients show and the form the user fills |
| `outputKeys` | Keys later nodes can read through key paths (`{{trigger.title}}`) |
| `validate(config)` | Errors of a configuration, checked when the workflow is saved |
| `execute(input)` | Runs the node in a runner and returns its output |
| `poll(input)` | Actions only: returns the recent events of the third party |

Each service is a NestJS module that registers its node types in the
`NodeRegistry` when it starts. `about.json`, the workflow validation, the
builder of the web client and the runners all read this registry: a node
type registered in a module appears everywhere, with no other catalogue to
update and no change to the clients.

## 3. Adding a REAction or a condition

A REAction to an existing service, here a `debug.uppercase` that publishes
its text in capitals:

1. In `backend/src/services/debug/debug.nodes.ts`, add the class:

   ```ts
   @Injectable()
   export class DebugUppercaseReaction implements NodeType {
     readonly service = 'debug';
     readonly operation = 'uppercase';
     readonly kind = 'reaction';
     readonly description = 'Publishes its text in capital letters.';
     readonly params = [
       {
         name: 'text',
         type: 'string',
         required: true,
         description: 'Text to publish.',
       },
     ] as const;
     readonly outputKeys = ['text'];

     validate(config: Record<string, unknown>): string[] {
       return checkParams(this.params, config);
     }

     async execute({ config }: NodeInput): Promise<NodeOutput> {
       return { text: String(config.text).toUpperCase() };
     }
   }
   ```

2. In `debug.module.ts`, add it to `providers`, inject it in the
   constructor and call `this.registry.register(...)` in `onModuleInit`.
3. Add a test next to the node (`*.spec.ts`): a valid and an invalid
   configuration, and what `execute` returns. For the `debug` service,
   `src/nodes/about.spec.ts` checks the exact list of its nodes in
   `about.json`: add yours there.
4. Restart the server: the REAction is in `GET /about.json` and in the
   builder.

A **condition** is written the same way with `kind = 'condition'`. Its
output must contain the boolean `result`, which chooses the `true` or
`false` edge (see `services/logic/logic.nodes.ts`).

Rules for every node:

- `validate` starts with `checkParams(this.params, config)`, then adds the
  rules of the node. A text value containing `{{` is a key path: the key it
  points to is checked when the workflow is saved, its value when the run
  reaches the node.
- `execute` throws on failure: the node and the run end as failed, with the
  message in the run history. Never put a token in the message.
- Calls to a third party go through `thirdPartyFetch`
  (`common/third-party-fetch.ts`), which bounds the wait (see the
  outgoing_calls documentation page).
- A user token is read with
  `OAuthConnectionService.getValidAccessToken(userId, service)`, which
  decrypts it and refreshes it when it expired.

## 4. Adding an Action

An Action is a node type with `kind = 'action'` and a `poll` method. Every
`POLL_INTERVAL_MS`, the hooks call `poll` for each enabled workflow starting
with this Action, keep the events not seen yet and queue one run per event.

```ts
async poll({ config, userId }: PollInput): Promise<PolledEvent[]> {
  const token = await this.oauthConnection.getValidAccessToken(userId, 'github');
  const issues = await this.githubClient.getIssues(token, owner, repo);

  return issues.map((issue) => ({
    id: issue.id,
    payload: { number: issue.number, title: issue.title },
  }));
}
```

- `id` must be stable and unique for one event: it is what prevents the same
  event from starting a second run. The first poll of a workflow only records
  the existing events, so enabling a workflow does not replay the past.
- `payload` is given to `execute({ event })` when the run starts, which
  turns it into the declared `outputKeys`.
- Return the recent events only, newest first, the way the third party lists
  them.

See `services/github/github.nodes.ts` (`GithubIssueOpenedAction`) for a
complete example, and the hooks documentation page for how events are
identified and persisted.

## 5. Adding a service

1. Create `backend/src/services/<name>/` with:
   - `<name>.nodes.ts`, the node types;
   - `<name>.client.ts` when the service has an HTTP API, built on
     `thirdPartyFetch`;
   - `<name>.module.ts`, which registers the node types in `onModuleInit`.
2. Import the module in **both** `backend/src/app.module.ts` (the server,
   for `about.json`, validation and hooks) and
   `backend/src/runner/runner.module.ts` (the runners, which execute the
   nodes).
3. When the user must grant access with OAuth 2.0, build an `OAuthProvider`
   (see `services/github/github-oauth.provider.ts`) and register it in
   `OAuthProviderRegistry` from the module. When its identifiers are not set,
   call `markUnavailable('<name>')` instead: the server still starts and the
   clients show the service as not configured. The connection, the callback,
   the encryption of the tokens and their refresh need no other code.
4. Add every new variable to `backend/.env.example` with a description and a
   harmless placeholder.
5. Add the service, its Actions and REActions to `docs/pages/services.md`.

## 6. Changing the API

- Every route is documented with its summary, description, parameters and
  answers. `npm run test:openapi` fails on any route or field without them.
- After a change, regenerate the types of the web client, with the server
  running, and commit them without reformatting:

  ```sh
  cd frontend
  npx openapi-typescript http://localhost:3000/api/docs-json -o src/api/schema.d.ts
  ```

- A change of the database schema comes with a migration in
  `backend/src/database/migrations/`, which the server applies when it
  starts.

## 7. Documentation

The developer documentation is in `docs/pages/`, one Markdown page per
subject, built with `make docs`. A new page is added to the table and the
list of `docs/pages/index.md`. A decision is documented with what was
measured, the alternatives and the consequences, so that it can be defended.
