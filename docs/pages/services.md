# Services, Actions and REActions {#services}

The product connects **9 services**, **7 of them through OAuth 2.0**, with
**17 Actions** and **17 REActions**. The subject asks, for a group of four, at
least 5 services, half of them through OAuth 2.0, and 10 Actions and REActions.

| Service | Connection | Actions | REActions |
| ------- | ---------- | ------- | --------- |
| Gmail | OAuth 2.0 (Google) | A mail is received, filtered by sender or subject; a mail with an attachment is received | Send a mail; label or archive a mail |
| Google Calendar | OAuth 2.0 (Google) | An event starts in a given number of minutes; an event is created | Create an event |
| GitHub | OAuth 2.0 | An issue is opened; a pull request is opened; a release is published | Create an issue; comment on an issue or a pull request |
| Notion | OAuth 2.0 | A page is added to a database | Create a page in a database; append content to a page |
| Todoist | OAuth 2.0 | A task is completed; a task with a given label is created | Create a task; complete a task |
| Discord | OAuth 2.0 (bot installation) | A message with a keyword is posted in a channel | Send a message to a channel |
| Spotify | OAuth 2.0 | A track is liked | Add a track to a playlist; like a track |
| Telegram | Bot token | The bot receives a message | Send a message |
| Reachy Mini | Address of the robot on the local network | An NFC tag is scanned; speech is detected, with its direction; a face is detected; the robot is picked up or shaken | Play an emotion or a dance; play a sound; turn the head towards a direction; wake up or go to sleep |

Google also provides OpenID Connect login (see @ref google_authentication).
Signing in identifies the AREA user; delegated access to Gmail or Google
Calendar requires separate service connections and permissions.

## Conditions

A workflow has at most one condition. It compares two texts, and its result
chooses the branch to follow. Upper and lower case are the same.

| Condition | True when |
| --------- | --------- |
| `logic.contains` | The value contains the expected text |
| `logic.equals` | The value is the expected text |

## Workflows we will demonstrate

| Workflow | Trigger | Condition | Reactions |
| -------- | ------- | --------- | --------- |
| Incident | Gmail: an alert mail is received | Its subject contains "critical" | Yes: GitHub issue, Notion page, Todoist task, Discord message, Reachy plays an alarmed emotion. No: Gmail label "low-priority" |
| Focus mode | Reachy: an NFC tag is scanned | | Todoist task, Discord message, Reachy nods |
| Meeting reminder | Google Calendar: an event starts in 5 minutes | | Reachy wakes up and plays a sound, Telegram message |
| Release | GitHub: a release is published | | Discord message, Reachy dances |

## Reachy Mini

The robot's daemon exposes a REST API on port 8000 of the robot, described by
an OpenAPI document. Its Actions poll `/api/nfc/tag`, `/api/state/doa`,
`/api/media/tracking/face` and `/api/state/imu`; its REActions call
`/api/move/play/recorded-move-dataset/...`, `/api/media/play_sound`,
`/api/move/goto` and `/api/move/play/wake_up` or `goto_sleep`.

The server must reach the robot on the local network, at an address the user
gives. It is the only service whose address comes from the user, so this
address is validated before any call.

- [Reachy Mini REST API](https://huggingface.co/docs/reachy_mini/main/API/rest-api)

## Gmail

Gmail uses OAuth 2.0 to access the user's mailbox independently of
Google OpenID Connect authentication.

### Configuration

Enable the Gmail API in Google Cloud and create an OAuth 2.0 web
application with the following callback URI:

`http://localhost:3000/oauth/gmail/callback`

Configure the backend environment:

- `GMAIL_CLIENT_ID`
- `GMAIL_CLIENT_SECRET`
- `GMAIL_REDIRECT_URI` (optional callback override)

The connector requests the `gmail.modify` scope, which allows reading,
sending and modifying messages.

Offline access is requested so workflows can run without an active
user session. Delegated credentials are encrypted and managed by the
shared OAuth module (see @ref oauth_lifecycle and @ref token_encryption).

### Actions and REActions

| Node | Parameters | Output keys |
| ---- | ---------- | ----------- |
| `gmail.mail_received` (Action) | `sender`, `subject` (optional) | `messageId`, `threadId`, `sender`, `recipient`, `subject`, `date` |
| `gmail.mail_with_attachment` (Action) | None | `messageId`, `threadId`, `sender`, `subject`, `fileNames`, `attachmentCount` |
| `gmail.send_mail` (REAction) | `recipient`, `subject`, `body` | `messageId`, `threadId`, `recipient`, `subject` |
| `gmail.label_or_archive` (REAction) | `messageId`, `mode`, `labelName` (required in label mode) | `messageId`, `threadId`, `mode`, `labelName`, `labelIds` |

### Implementation

The Gmail client uses the REST API and the shared HTTP timeout.

The Actions poll the inbox for recent messages. The first poll
initializes the polling state without triggering workflows.
Subsequent polls enqueue previously unseen message identifiers.

Attachment names are extracted recursively from the MIME structure.
Attachment contents are not downloaded separately.

Emails are composed with Nodemailer and submitted to Gmail as
Base64URL-encoded MIME messages.

Archiving removes the INBOX label without deleting the message.
Labelling resolves an existing user-defined label by its name.

### Security

- OAuth credentials are obtained through OAuthConnectionService.
- Access tokens and refresh tokens are encrypted at rest.
- Message identifiers are validated before API calls.
- Email addresses and headers are validated before sending.
- Resolved workflow parameters are validated again during execution.
- API errors do not include sensitive response contents.
- Email metadata and configured message bodies may appear in run
  history and must be treated as personal data.

### Limits

- Actions inspect messages from the last day in the inbox.
- Each poll retrieves at most 50 matching messages.
- The shared polling state keeps at most 1000 seen event identifiers.
- Sending supports one recipient and plain-text content.
- Custom labels must already exist.
- Delivery and workflow effects are not guaranteed exactly once.
- Google refresh tokens may expire after seven days while the OAuth
  application is in testing mode.
- Gmail restricted scopes may require Google verification before
  public deployment.

## Google Calendar

Google Calendar shares its delegated OAuth 2.0 connection with Gmail.
Both services use the same encrypted access and refresh tokens and the
same authorization callback, `/oauth/gmail/callback`.

### Configuration

Enable the Google Calendar API in the Google Cloud project used by Gmail
and add the following OAuth scope:

`https://www.googleapis.com/auth/calendar.events`

This permission allows AREA to read and create calendar events.

Calendar requires `GOOGLE_CLIENT_ID` to be configured, as well as the
delegated Gmail OAuth credentials. Without them, the services page shows
Calendar as not configured and the server still starts.

The delegated connection is separate from the Google OpenID Connect
authentication used to sign in to AREA.

### Existing connections

Existing Gmail connections must be authorized again when Calendar is
enabled, because their previously granted permissions do not necessarily
include Calendar access.

The server stores the scopes granted by Google and checks them before
using an access token. If a required permission is missing, the user
must reconnect the service.

Disconnecting either Gmail or Calendar disconnects both services because
they share the same authorization.

### Available nodes

| Node | Parameters | Keys |
| ---- | ---------- | ---- |
| `google_calendar.event_starting_soon` (Action) | `minutes` (1 to 10080) | `eventId`, `title`, `start`, `end`, `created`, `htmlLink` |
| `google_calendar.event_created` (Action) | None | `eventId`, `title`, `start`, `end`, `created`, `htmlLink` |
| `google_calendar.create_event` (REAction) | `title`, `start`, `end` | `eventId`, `htmlLink` |

### Event starting soon

The Action detects events starting within the configured number of
minutes. Event times are compared as UTC instants, independently of
the timezone of the event or the server.

All-day events, cancelled events and events that have already started
are ignored.

Previously detected event identifiers are retained by the polling
state, preventing repeated runs across consecutive polls.

Unlike other polling Actions, this Action can trigger on its first
poll when an upcoming event matches the configured interval.

### Event created

The first poll establishes a timestamp checkpoint and starts no run.

Subsequent polls retrieve recently updated events and compare their
creation timestamps with the previous checkpoint. Editing an existing
event does not trigger a workflow.

All-day events are supported. Recurring events are detected as newly
created series rather than individual occurrences.

### Create an event

The REAction creates an event in the user's primary calendar. Its title,
start and end parameters support key paths.

Dates must use ISO 8601 date-time strings with an explicit UTC offset,
for example:

- Start: `2026-12-25T14:00:00+01:00`
- End: `2026-12-25T15:00:00+01:00`

The end must be strictly after the start. Validation is performed both
when saving the workflow and when executing the node, after resolving
key paths.

The event identifier and Google Calendar link are published as outputs.

### Limits

- Only the user's primary calendar is supported.
- Detection depends on the configured polling interval. An upcoming
  event can be missed if it starts between two polls.
- Event identifiers are retained to prevent repeated notifications,
  increasing the size of the polling state over time.
- As with other REActions, event creation is not idempotent when a run
  is executed again after a runner failure.


### Testing

From the backend directory:

\`\`\`sh
npm run test -- gmail --runInBand
npm run lint
npm run build
\`\`\`

All Gmail API calls are mocked in unit tests.
Real integration tests require a configured Google OAuth application
and an authorized Gmail test account.

## Telegram

Telegram is connected with the token of one bot of the server, created with
[\@BotFather](https://t.me/BotFather) and written in `TELEGRAM_BOT_TOKEN`. The
user connects nothing: the services page shows *no connection needed*.

| Node | Parameters | Keys |
| ---- | ---------- | ---- |
| `telegram.message_received` (Action) | `chatId`; `keyword`, optional, case-insensitive | `id`, `text`, `from`, `chatId`, `date` |
| `telegram.send_message` (REAction) | `chatId`, `text` (4096 characters at most) | `id`, `text`, `chatId`, `date` |

A chat ID is a number: the ID of a user, or a negative number for a group.
To find it, send a message to the bot, then open
`https://api.telegram.org/bot<token>/getUpdates`: the ID is `message.chat.id`.

**How the Action reads the messages.** A bot cannot read the history of a
chat, it only receives updates. The Action calls `getUpdates` with an offset
of -100: Telegram returns the last 100 updates of the bot and confirms none
of them, so every workflow that polls the bot sees the same messages. Each
Action keeps the messages of its chat that a bot did not send, and the
polling state removes the ones already seen. The Actions of one poll share a
single call to Telegram.

**The text is sent as is**, without `parse_mode`: a value from a key path
that contains HTML or Markdown is shown, never interpreted.

### Limits

- A message is missed when the bot receives more than 100 updates, in all
  its chats, between two polls of one minute. Telegram keeps an update for
  24 hours at most.
- In a group, the bot only receives the commands and the messages that
  mention it. To trigger on every message, turn off its privacy mode:
  `/setprivacy` with \@BotFather, then add the bot to the group again.
- The bot is read with `getUpdates`: no webhook may be set on it, and no
  other program may read its updates.
- The token is part of the URL of every call. The errors of the client never
  contain the URL, and a test checks that no error message contains the
  token.
- **Any user can enter any chat ID**, so a workflow can read or write in a
  chat of the bot that belongs to someone else. Discord has the same limit
  with its channels. The fix is to link a chat to a user: a link
  `https://t.me/<bot>?start=<one-time code>` that the bot receives as
  `/start <code>`, and the nodes then accept only the chats of their user.


## Notion

Notion is connected with OAuth 2.0, through a *public connection* created in the
[developer portal](https://app.notion.com/developers/connections). Its callback
is `<API_URL>/oauth/notion/callback` and its identifiers are written in
`NOTION_CLIENT_ID` and `NOTION_CLIENT_SECRET`. Without them, the services page
shows Notion as not configured and the server still starts.

Notion has no scopes: what the connection may do (read and write content) is set
on the connection, in the portal, and **the user chooses the pages the connection
may reach** while authorizing it. A database created later must be shared with
the connection, with the menu `···` of the page, then *Connections*.

| Node | Parameters | Keys |
| ---- | ---------- | ---- |
| `notion.page_added` (Action) | `databaseId` | `id`, `title`, `url`, `createdTime` |
| `notion.create_page` (REAction) | `databaseId`, `title` (2000 characters at most) | `id`, `title`, `url` |
| `notion.append_content` (REAction) | `pageId`, `content` (10000 characters at most) | `pageId`, `blockCount` |

An ID is the 32 hexadecimal characters in the address of a database or a page,
with or without dashes. For a database, take the characters before `?v=`: the
ones after are the ID of a view. A value that is not an ID is refused when the
workflow is saved, and again when the node runs.

Both REActions accept key paths in all their parameters, so `append_content` can
write in the page that `create_page` just made, with `{{ reaction_1.id }}`.

**How the Action reads the pages.** It asks for the 20 pages most recently
created in the database. The first poll only records them and starts no run, then
each new page starts one.

**The API.** The client sends `Notion-Version: 2025-09-03`. Since Notion
separated databases from their data sources, pages are listed and created in a
data source: each call first reads the database to find its first data source,
which is enough for a database that has only one.

**Title and text.** A page is created with its title in the property whose ID is
`title`: Notion gives this ID to the title property of every data source,
whatever its name. Texts are sent as they are, never read as Markdown.
`append_content` writes one paragraph for each line that is not empty, cuts a
line of more than 2000 characters in several pieces of the same paragraph, and
sends 100 paragraphs at most in a request. It stops at the first request that
fails.

### Limits

- A database or a page that is not shared with the connection gives the error
  `object_not_found`. For a REAction, the error is kept in the result of the
  node. For an Action, only the logs of the server show it.
- A run delivered again after a runner died executes its running node again, so
  a page can be created twice, as for every REAction. Idempotent REActions are
  planned.
- The answer of Notion to the exchange of the code has no expiry date, so
  `expires_at` stays empty and the server does not refresh the token ahead of
  time.
- The Action sees the 20 newest pages: when more are created between two polls,
  the oldest ones are missed.
- A content of more than 10000 characters is refused, to keep one run to a few
  calls to Notion.



## Todoist

Todoist is connected with OAuth 2.0, through an application created in the
[App Management Console](https://app.todoist.com/app/settings/integrations/app-management)
of Todoist. Its OAuth redirect URL is `<API_URL>/oauth/todoist/callback` and its
identifiers are written in `TODOIST_CLIENT_ID` and `TODOIST_CLIENT_SECRET`.
Without them, the services page shows Todoist as not configured and the server
still starts.

The connection asks for one permission, `data:read_write`: read the tasks, add
tasks and complete them. It never asks to delete anything.

An application created today gets access tokens that last one hour, with a
refresh token that changes at each refresh: the server refreshes the token
before it expires. An older application gets tokens that do not expire and have
no refresh token. When the user disconnects Todoist, the server deletes the
connection, then revokes the access token at Todoist.

| Node | Parameters | Keys |
| ---- | ---------- | ---- |
| `todoist.task_created` (Action) | `label` | `id`, `content`, `description`, `labels`, `url`, `addedAt` |
| `todoist.task_completed` (Action) | none | `id`, `content`, `description`, `labels`, `url`, `completedAt` |
| `todoist.create_task` (REAction) | `content`; `description`, optional | `id`, `content`, `url` |
| `todoist.complete_task` (REAction) | `taskId` | `id` |

`labels` is a text such as `urgent, home`, so that it can be written in a
message. A label can be given with or without the `@` of Todoist. The ID of a
task is made of letters and digits. `create_task` publishes it, so
`complete_task` can use it with `{{ reaction_1.id }}`. Both REActions accept key
paths in all their parameters.

**How the Actions read the tasks.** `task_created` asks for the active tasks
that have the label, and `task_completed` for the tasks completed during the
last 24 hours, one page of 200 at most. The first poll only records them and
starts no run, then each new task starts one. The event of a completed task is
identified by the task and by the time it was completed, so a recurring task
that is completed again starts a new run.

**A token that Todoist refuses.** When Todoist answers `401` to a node, for
example because the user revoked the application, the server marks the
connection as to be made again and the node fails. The next polls skip the
Actions of Todoist without an error and without calling Todoist, the services
page offers to reconnect, and connecting again clears the mark (see
@ref oauth_lifecycle).


### Limits

- `task_created` also starts when a label is added to a task that already
  exists: the Action sees the tasks that have the label, not the moment they
  were created.
- A task that is completed before the workflow is enabled starts nothing, and
  `task_completed` only looks back 24 hours.
- Past 200 tasks with the label, or 200 tasks completed in 24 hours, the next
  ones are not read.
- Todoist reads the `@name` written in the content of a new task as a label,
  and removes it from the content. A title that comes from a third party and
  contains `@name` gives the task this label, and can start a `task_created`
  workflow that watches it.
- A run delivered again after a runner died executes its running node again, so
  a task can be created twice, as for every REAction.
