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
