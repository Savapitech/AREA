"""Task breakdown of AREA: tasks, sub-tasks, owners, priorities, sprints, estimates and dependencies.

Run from this folder: python3 tasks.py > tasks.md
When state.json exists (written by create_issues.py), the table links each row to its GitHub issue.
"""
import json, os
from collections import defaultdict

SPRINTS = {
    "S1": ("2026-11-30", "2026-12-06"),
    "S2": ("2026-12-07", "2026-12-13"),
    "S3": ("2026-12-14", "2026-12-20"),
    "S4": ("2026-12-21", "2026-12-27"),
    "S5": ("2026-12-28", "2027-01-03"),
    "S6": ("2027-01-04", "2027-01-10"),
    "S7": ("2027-01-11", "2027-01-18"),
}
MILESTONE = {s: ("MVP" if s in ("S1", "S2") else "Final") for s in SPRINTS}
S, T, E, A, ALL = "Savinien", "Titouan", "Enzo", "Arthur", "All"

# id, area, title, owner, priority, sprint, days, depends on
TASKS = [
    # id, area, title, owner, priority, sprint, days, depends on
    ('T01', 'Infra', 'Repository layout: server/, web/, mobile/, deploy/, shared conventions', S, 'P0', 'S1', 0.5, []),
    ('T02', 'Infra', 'Docker Compose of the whole stack (PostgreSQL, Redis, server, runner, web, APK build, Mailpit) with a complete .env.example', S, 'P0', 'S1', 1.5, ['T01']),
    ('T03', 'Infra', 'CI on every pull request: lint, tests and build of the server, the web and the mobile clients, APK on an x86_64 runner', S, 'P0', 'S1', 1.5, ['T01']),
    ('T04', 'Server', 'NestJS server skeleton: configuration, TypeORM migrations, Swagger with the compiler plugin', T, 'P0', 'S1', 1, ['T01']),
    ('T05', 'Server', 'Data model and migrations: users, identities, service subscriptions, workflows, nodes, runs', T, 'P0', 'S1', 1.5, ['T04']),
    ('T06', 'Web', 'React skeleton: Vite, router, react-i18next FR/EN, TypeScript client generated from the OpenAPI, layout', E, 'P0', 'S1', 1, ['T04']),
    ('T07', 'Mobile', 'Flutter skeleton: gen-l10n FR/EN, server address setting, Dart client generated from the OpenAPI, secure storage', A, 'P0', 'S1', 1, ['T04']),
    ('T08', 'Server', 'Local registration with email confirmation, login with JWT, same response time for unknown emails', T, 'P0', 'S1', 2, ['T05']),
    ('T09', 'Server', 'OpenID Connect login with Google and its button in the web client, link of the external identity to a local account, documented', T, 'P1', 'S3', 2, ['T08']),
    ('T10', 'Server', 'OAuth 2.0 subscription to services (state, PKCE where supported, refresh), delegated credential lifecycle documented', T, 'P0', 'S2', 2, ['T05']),
    ('T11', 'Server', 'Node interface (validate, execute, declared keys), registry at start-up, service discovery endpoint about.json', S, 'P0', 'S1', 1.5, ['T05']),
    ('T12', 'Server', 'Workflow API (create, list, update, enable, delete) with validation on save: one condition, two branches that do not merge, key paths against declared keys', T, 'P0', 'S2', 2, ['T05', 'T11']),
    ('T13', 'Server', 'Key path substitution, data only, with the documented behavior for missing values', E, 'P0', 'S2', 1, ['T12']),
    ('T14', 'Server', 'ENG-ASYNC: queue (BullMQ against pg-boss, measured) and runner entry point, timeouts, capacity from configuration', S, 'P0', 'S2', 3, ['T02', 'T11']),
    ('T15', 'Server', 'Execution in the runners: walk the nodes, condition branch, run and node results persisted and exposed by the API', S, 'P0', 'S2', 2, ['T13', 'T14']),
    ('T16', 'Server', 'Hooks: polling scheduler, deduplication by source and external id, runs enqueued', A, 'P0', 'S2', 1.5, ['T14']),
    ('T17', 'Connector', 'Gmail: 2 Actions, 2 REActions', T, 'P1', 'S3', 2, ['T10', 'T11']),
    ('T18', 'Connector', 'GitHub: 3 Actions, 2 REActions', A, 'P0', 'S2', 2, ['T10', 'T11']),
    ('T19', 'Connector', 'Discord: 1 Action, 1 REAction', A, 'P0', 'S2', 1.5, ['T10', 'T11']),
    ('T20', 'Web', 'Registration, confirmation and login pages', E, 'P0', 'S1', 1.5, ['T06', 'T08']),
    ('T21', 'Web', 'Services page: catalogue from about.json, subscribe and unsubscribe through OAuth', E, 'P0', 'S2', 1, ['T10', 'T20']),
    ('T22', 'Web', 'Workflow list: enable, disable, delete', E, 'P0', 'S2', 0.5, ['T12', 'T20']),
    ('T23', 'Web', 'Builder v1 with React Flow: trigger, condition, reactions, node forms from the catalogue, key path picker, save errors shown', E, 'P0', 'S2', 3, ['T12', 'T21']),
    ('T24', 'Mobile', 'Login and registration, token in secure storage', A, 'P0', 'S2', 1.5, ['T07', 'T08']),
    ('T25', 'Mobile', 'Workflow list: enable and disable', A, 'P1', 'S3', 1, ['T24']),
    ('T26', 'Feature', 'SYS-HEALTH: /health reporting the database, Google, Redis and the runners, answered within one second', T, 'P1', 'S3', 1, ['T14']),
    ('T27', 'Feature', 'SYS-SECRETS: secret scan of the content and the history in CI, no secret in logs', A, 'P0', 'S1', 1, ['T02', 'T03']),
    ('T28', 'Feature', 'SEC-DEPS: OSV-Scanner on the server and both clients in CI, blocking threshold, report', A, 'P0', 'S1', 1, ['T03']),
    ('T29', 'Feature', 'SEC-CRYPTO: tokens encrypted with AES-256-GCM, key outside code and database, tamper detection, rotation documented', T, 'P0', 'S2', 1.5, ['T10']),
    ('T30', 'Feature', 'ENG-ASYNC evidence: runner stopped, runs queued, runner restarted, no run lost', S, 'P0', 'S2', 0.5, ['T15']),
    ('T31', 'Quality', 'Test that fails when the server and its OpenAPI description disagree, run in CI', A, 'P0', 'S1', 1, ['T04', 'T03']),
    ('T32', 'Quality', 'Tests of the important behaviors: authentication, workflow validation, execution', E, 'P0', 'S2', 1.5, ['T08', 'T12', 'T15']),
    ('T33', 'Docs', 'First technical documentation: core architecture, workflow model and failure semantics', T, 'P0', 'S2', 1, ['T12', 'T15']),
    ('T34', 'Docs', 'Updated plan, analysis of the changes, revision of the feature selection', S, 'P0', 'S2', 0.5, []),
    ('T35', 'Demo', 'MVP workflow end to end on Compose: GitHub issue opened, condition on its title, Discord message and GitHub comment', S, 'P0', 'S2', 0.5, ['T15', 'T16', 'T18', 'T19', 'T23']),
    ('T36', 'Demo', 'MVP rehearsal: each member explains their own contribution', ALL, 'P0', 'S2', 0.5, ['T35']),
    ('T37', 'Connector', 'Google Calendar: 2 Actions, 1 REAction', T, 'P1', 'S4', 1.5, ['T10', 'T11']),
    ('T38', 'Connector', 'Notion: 1 Action, 2 REActions', E, 'P1', 'S3', 1.5, ['T10', 'T11']),
    ('T39', 'Connector', 'Todoist: 2 Actions, 2 REActions', E, 'P1', 'S3', 1, ['T10', 'T11']),
    ('T40', 'Connector', 'Telegram: 1 Action, 1 REAction', S, 'P1', 'S3', 1, ['T11']),
    ('T41', 'Connector', 'Reachy Mini: robot address validated, 4 Actions (NFC, speech, face, IMU), 4 REActions', S, 'P1', 'S3', 3, ['T11', 'T16']),
    ('T42', 'Connector', 'Spotify: 1 Action, 2 REActions', A, 'P2', 'S5', 1.5, ['T10', 'T11']),
    ('T43', 'Feature', 'ENG-RETRY: retries with growing delays from configuration, idempotent REActions, dead letter store and replay', S, 'P1', 'S4', 3, ['T15']),
    ('T44', 'Feature', 'SYS-OBS: immutable run records, Prometheus metrics, provisioned Grafana dashboard, web views of the runs', E, 'P1', 'S4', 3, ['T15']),
    ('T45', 'Feature', 'SYS-BACKUP: scheduled pg_dump outside the container, restore script, worst case loss stated', T, 'P1', 'S4', 1.5, ['T02', 'T29']),
    ('T46', 'Feature', 'SYS-RELEASE: images tagged by commit and published, release on tag with APK and changelog, deployment without build, automatic rollback, README badge', E, 'P1', 'S5', 3, ['T03']),
    ('T47', 'Feature', 'SYS-K8S: manifests, several server replicas, configuration and secrets from the cluster, hooks detected once, diagnosis of a broken component', A, 'P1', 'S6', 3.5, ['T46', 'T27']),
    ('T48', 'Mobile', 'Google login through the system browser and a deep link', A, 'P1', 'S3', 1.5, ['T09', 'T24']),
    ('T49', 'Mobile', 'Services: subscribe through OAuth in the browser', A, 'P1', 'S3', 1.5, ['T10', 'T24']),
    ('T50', 'Mobile', 'Run history: what each workflow did', A, 'P1', 'S4', 1, ['T15', 'T25']),
    ('T51', 'Mobile', 'WCAG AA: meetsGuideline tests on every screen, FR/EN on the whole flow', A, 'P1', 'S5', 1, ['T49']),
    ('T52', 'Web', 'Builder: keyboard and screen reader use, workflows with 4 reactions and more', E, 'P1', 'S5', 2, ['T23']),
    ('T53', 'Web', 'Responsive layout, visual consistency, FR/EN on the whole flow', E, 'P1', 'S6', 1.5, ['T23']),
    ('T54', 'Mobile', 'iOS build (bonus)', S, 'P2', 'S6', 1, ['T49']),
    ('T55', 'Quality', 'Unit and functional tests of the success and failure paths', T, 'P1', 'S6', 2, ['T32']),
    ('T56', 'Demo', 'Incident workflow with 5 reactions, end to end', S, 'P1', 'S6', 0.5, ['T17', 'T37', 'T38', 'T39', 'T41']),
    ('T57', 'Docs', 'README: setup, operation and public API', T, 'P1', 'S6', 1, []),
    ('T58', 'Docs', 'HOWTOCONTRIBUTE: add a service, an Action, a REAction and a node', S, 'P1', 'S6', 1, ['T11']),
    ('T59', 'Docs', 'Persistence model and data structures, workflow model and failure semantics (final)', T, 'P1', 'S6', 1, ['T33']),
    ('T60', 'Docs', 'Accessibility audit report: web client', E, 'P1', 'S6', 1, ['T52', 'T53']),
    ('T61', 'Docs', 'Accessibility audit report: mobile client', A, 'P1', 'S6', 1, ['T51']),
    ('T62', 'Docs', 'Evidence pages of ENG-ASYNC and ENG-RETRY', S, 'P1', 'S7', 1, ['T43']),
    ('T63', 'Docs', 'Evidence pages of SEC-CRYPTO (security template), SYS-BACKUP and SYS-HEALTH', T, 'P1', 'S7', 1, ['T45']),
    ('T64', 'Docs', 'Evidence pages of SYS-OBS and SYS-RELEASE', E, 'P1', 'S7', 1, ['T44', 'T46']),
    ('T65', 'Docs', 'Evidence pages of SYS-K8S, SYS-SECRETS and SEC-DEPS (security template)', A, 'P1', 'S7', 1, ['T47']),
    ('T66', 'Docs', "Architecture decisions: alternatives, consequences, revisions, and the answer to each member's question", ALL, 'P1', 'S7', 1, []),
    ('T67', 'Docs', 'Final planning artifacts and post-mortem', ALL, 'P1', 'S7', 1, []),
    ('T68', 'Demo', 'Presentation, demonstration script and fallback recording (Reachy and third parties)', ALL, 'P0', 'S7', 1.5, ['T56']),
]

# Sub-tasks of the long tasks: same owner, priority and sprint as their parent.
# Their days add up to the days of the parent.
SUBTASKS = {
    "T02": [("PostgreSQL, Redis and Mailpit services with volumes", 0.5), ("Server and runner images and services", 0.5), ("Web and APK build services, complete .env.example", 0.5)],
    "T03": [("Server job: lint, tests, build", 0.5), ("Web job: lint, tests, build", 0.5), ("Mobile job: analyze, tests, APK on an x86_64 runner", 0.5)],
    "T05": [("Users and external identities", 0.5), ("Service subscriptions and delegated tokens", 0.5), ("Workflows, nodes, runs and node results", 0.5)],
    "T08": [("Registration with hashed passwords", 0.5), ("Email confirmation through Mailpit", 0.5), ("Login with JWT and the authentication guard", 0.5), ("Same response time for unknown emails, with its test", 0.5)],
    "T09": [("Google OpenID Connect flow on the server", 1), ("Linking rules between external and local identities, documented", 0.5), ("Google login button and callback in the web client", 0.5)],
    "T10": [("Authorization and callback with state and PKCE", 1), ("Token refresh, and revocation on unsubscribe", 0.5), ("Lifecycle of delegated credentials, documented", 0.5)],
    "T11": [("Node interface: validate, execute, declared keys", 0.5), ("Registry of node types at start-up", 0.5), ("Versioned service discovery endpoint about.json", 0.5)],
    "T12": [("Workflow endpoints: create, list, update, enable, delete", 0.5), ("Structural validation: one condition, two branches, no merge", 0.5), ("Key path validation against declared keys", 0.5), ("Tests on a set of invalid workflows", 0.5)],
    "T14": [("BullMQ against pg-boss, measured and decided", 1), ("Run enqueued when an Action is detected", 0.5), ("Runner entry point without HTTP server", 0.5), ("Timeouts on third party calls", 0.5), ("Runner capacity from configuration, scaled with Compose", 0.5)],
    "T15": [("Walk of the nodes and condition branches", 1), ("Run and node results persisted", 0.5), ("Run history endpoints", 0.5)],
    "T16": [("Polling scheduler", 0.5), ("Deduplication by source and external id", 0.5), ("Runs enqueued on detection, with tests", 0.5)],
    "T17": [("Action: mail received, filtered by sender or subject", 0.5), ("Action: mail with an attachment received", 0.5), ("REAction: send a mail", 0.5), ("REAction: label or archive a mail", 0.5)],
    "T18": [("Actions: issue opened, pull request opened, release published", 1), ("REActions: create an issue, comment", 1)],
    "T19": [("Bot installation through OAuth 2.0", 0.5), ("Action: message with a keyword", 0.5), ("REAction: send a message", 0.5)],
    "T20": [("Registration and confirmation pages", 0.75), ("Login page and session handling", 0.75)],
    "T23": [("Canvas with trigger, condition and reactions", 1), ("Node forms generated from the catalogue", 1), ("Key path picker", 0.5), ("Save with the validation errors of the server shown", 0.5)],
    "T24": [("Login and registration screens", 1), ("Token in secure storage, logout", 0.5)],
    "T29": [("Tokens encrypted with AES-256-GCM", 0.5), ("Key provisioning and rotation, documented", 0.5), ("Tamper detection, database dump before and after", 0.5)],
    "T32": [("Authentication tests", 0.5), ("Workflow validation tests", 0.5), ("Execution tests", 0.5)],
    "T37": [("Actions: event starting soon, event created", 1), ("REAction: create an event", 0.5)],
    "T38": [("Action: page added to a database", 0.5), ("REActions: create a page, append content", 1)],
    "T41": [("Robot address in the subscription, validated before any call", 0.5), ("Actions: NFC tag scanned, robot picked up or shaken", 0.5), ("Actions: speech detected, face detected", 0.5), ("REActions: play an emotion or a dance, play a sound", 0.5), ("REActions: turn the head, wake up or go to sleep", 0.5), ("Tests against a recorded mock of the robot API", 0.5)],
    "T42": [("Action: track liked", 0.5), ("REActions: add to a playlist, like a track", 1)],
    "T43": [("Retry policy with growing delays, from configuration", 1), ("Idempotency of side-effecting REActions", 1), ("Dead letter store, inspection and replay", 1)],
    "T44": [("Immutable run records", 0.5), ("Prometheus metrics endpoint", 0.5), ("Grafana dashboard provisioned with the stack", 1), ("Web views: activity over a period, AREA that fail most", 1)],
    "T45": [("Scheduled pg_dump stored outside the container", 0.5), ("Restore script", 0.5), ("Worst case loss and protection of tokens in backups, documented", 0.5)],
    "T46": [("Images tagged with the commit and published", 0.5), ("Release on tag with the APK and a changelog", 1), ("Deployment of published images, rollback when the post-deployment check fails", 1), ("Redeploy of an earlier release, README badge", 0.5)],
    "T47": [("Manifests of the whole product", 1), ("Server replicas, configuration and secrets from cluster objects", 1), ("Hooks detecting each event once with several replicas", 1), ("Diagnosis of a broken component with the cluster command line", 0.5)],
    "T48": [("Login in the system browser and return through a deep link", 1), ("Tests of the login flow", 0.5)],
    "T49": [("Services screen from about.json", 0.5), ("OAuth subscription in the browser", 1)],
    "T52": [("Keyboard use of the canvas", 1), ("Screen reader announcements", 0.5), ("Workflows with 4 reactions and more", 0.5)],
    "T53": [("Responsive layout", 0.75), ("FR/EN on the whole flow", 0.75)],
    "T55": [("Server success and failure paths", 1), ("Client success and failure paths", 1)],
    "T68": [("Slides", 0.5), ("Demonstration script", 0.5), ("Fallback recording", 0.5)],
}

ids = {t[0]: t for t in TASKS}
order = list(SPRINTS)
errors = []
for tid, _, _, _, _, sprint, _, deps in TASKS:
    for d in deps:
        if d not in ids:
            errors.append(f"{tid} depends on unknown {d}")
        elif order.index(ids[d][5]) > order.index(sprint):
            errors.append(f"{tid} ({sprint}) depends on {d} planned later ({ids[d][5]})")
for parent, subs in SUBTASKS.items():
    if parent not in ids:
        errors.append(f"sub-tasks of unknown {parent}")
    elif abs(sum(d for _, d in subs) - ids[parent][6]) > 1e-9:
        errors.append(f"{parent}: sub-tasks add up to {sum(d for _, d in subs)}, parent is {ids[parent][6]}")
assert not errors, "\n".join(errors)

load = defaultdict(lambda: defaultdict(float))
for _, _, _, owner, _, sprint, days, _ in TASKS:
    for person in ([S, T, E, A] if owner == ALL else [owner]):
        load[person][sprint] += days

created = json.load(open("state.json"))["issues"] if os.path.exists("state.json") else {}
def issue(key):
    return f"[#{created[key]['number']}](https://github.com/Savapitech/AREA/issues/{created[key]['number']})" if key in created else ""
print("| Id | Issue | Area | Task | Owner | Priority | Sprint | Dates | Days | Depends on |")
print("| -- | ----- | ---- | ---- | ----- | -------- | ------ | ----- | ---: | ---------- |")
for ms in ("MVP", "Final"):
    print(f"| | | | **{ms}** | | | | | | |")
    for tid, area, title, owner, prio, sprint, days, deps in TASKS:
        if MILESTONE[sprint] == ms:
            a, b = SPRINTS[sprint]
            print(f"| {tid} | {issue(tid)} | {area} | **{title}** | {owner} | {prio} | {sprint} | {a[5:]} → {b[5:]} | {days:g} | {', '.join(deps) or '-'} |")
            for i, (stitle, sdays) in enumerate(SUBTASKS.get(tid, []), 1):
                print(f"| {tid}.{i} | {issue(f'{tid}.{i}')} | {area} | ↳ {stitle} | {owner} | {prio} | {sprint} | | {sdays:g} | |")
print()
print("| Member | " + " | ".join(order) + " | MVP | Final | Total |")
print("| ------ | " + " | ".join("---:" for _ in order) + " | ---: | ---: | ---: |")
for p in (S, T, E, A):
    mvp = sum(load[p][s] for s in order if MILESTONE[s] == "MVP")
    fin = sum(load[p][s] for s in order if MILESTONE[s] == "Final")
    print(f"| {p} | " + " | ".join(f"{load[p][s]:g}" for s in order) + f" | {mvp:g} | {fin:g} | {mvp + fin:g} |")
print()
nsub = sum(len(v) for v in SUBTASKS.values())
print(f"{len(TASKS)} tasks and {nsub} sub-tasks: {len(TASKS) + nsub} issues")
print(f"{len(TASKS)} tasks; P0 {sum(t[4]=='P0' for t in TASKS)}, P1 {sum(t[4]=='P1' for t in TASKS)}, P2 {sum(t[4]=='P2' for t in TASKS)}")
