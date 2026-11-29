"""Gives every task and sub-task a start and a target date.

Each member works on one task at a time, inside the sprint of the task, and
the task that can start first is placed first. A task never starts before
the tasks it depends on end, unless its sprint ends first. Sub-tasks follow
each other inside the dates of their parent. Tasks owned by everyone are
placed at the end of their sprint. Writes schedule.json.
"""
import contextlib, io, json, math
from datetime import date, timedelta

ns = {}
with contextlib.redirect_stdout(io.StringIO()):
    exec(open("tasks.py").read(), ns)
TASKS, SUBTASKS, SPRINTS = ns["TASKS"], ns["SUBTASKS"], ns["SPRINTS"]


def d(s):
    return date.fromisoformat(s)


cursor = {}      # (owner, sprint) -> offset in days from the sprint start
ends = {}        # task id -> end, as a float number of days since 2026-11-30
origin = d("2026-11-30")
schedule = {}


def put(key, start, length):
    first = origin + timedelta(days=math.floor(start + 1e-9))
    last = origin + timedelta(days=max(math.ceil(start + length - 1e-9) - 1, math.floor(start + 1e-9)))
    schedule[key] = {"start": first.isoformat(), "target": last.isoformat()}


pending = list(TASKS)
while pending:
    ready = [t for t in pending if all(x in ends for x in t[7])]
    best = None
    for t in ready:
        tid, _, _, owner, _, sprint, days, deps = t
        s0 = (d(SPRINTS[sprint][0]) - origin).days
        s1 = (d(SPRINTS[sprint][1]) - origin).days + 1
        if owner == "All":
            start = max([s1 - days] + [ends[x] for x in deps])
        else:
            start = max([s0, cursor.get((owner, sprint), s0)] + [ends[x] for x in deps])
        start = min(start, s1 - days)
        if best is None or start < best[0]:
            best = (start, t)
    start, t = best
    tid, _, _, owner, _, sprint, days, deps = t
    pending.remove(t)
    cursor[(owner, sprint)] = start + days
    ends[tid] = start + days
    put(tid, start, days)
    s = start
    for i, (_, sdays) in enumerate(SUBTASKS.get(tid, []), 1):
        put(f"{tid}.{i}", s, sdays)
        s += sdays

json.dump(schedule, open("schedule.json", "w"), indent=1)
print(len(schedule), "dated issues")
