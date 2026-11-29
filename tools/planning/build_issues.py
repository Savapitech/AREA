import json, sys, io, contextlib
ns = {}
with contextlib.redirect_stdout(io.StringIO()):
    exec(open("tasks.py").read(), ns)
tns = {}; exec(open("texts.py").read(), tns); TEXTS = tns["TEXTS"]
LOGIN = {"Savinien": "savalet", "Titouan": "Titouanhct", "Enzo": "eiffis", "Arthur": "Arthur-gtr"}
MILESTONE = {"MVP": 2, "Final": 3}
MONTH = {"11": "November", "12": "December", "01": "January"}

def day(d):
    return f"{int(d[8:])} {MONTH[d[5:7]]}"

def days(n):
    return "half a day" if n == 0.5 else ("1 day" if n == 1 else f"{n:g} days")

issues, missing = [], []
for tid, area, _, owner, prio, sprint, d, deps in ns["TASKS"]:
    start, end = ns["SPRINTS"][sprint]
    who = list(LOGIN.values()) if owner == "All" else [LOGIN[owner]]
    labels = [prio, area.lower(), f"sprint {sprint[1]}"]
    ms = MILESTONE[ns["MILESTONE"][sprint]]
    when = f"Sprint {sprint[1]}, {day(start)} to {day(end)}."
    if tid not in TEXTS:
        missing.append(tid); continue
    title, body = TEXTS[tid]
    issues.append(dict(key=tid, title=title, body=f"{body}\n\nEstimate: {days(d)}. {when}",
                       assignees=who, labels=labels, milestone=ms, deps=deps, parent=None))
    for i, (_, sd) in enumerate(ns["SUBTASKS"].get(tid, []), 1):
        key = f"{tid}.{i}"
        if key not in TEXTS:
            missing.append(key); continue
        st, sb = TEXTS[key]
        issues.append(dict(key=key, title=st, body=f"{sb}\n\nEstimate: {days(sd)}. {when}",
                           assignees=who, labels=labels, milestone=ms, deps=[], parent=tid))
extra = set(TEXTS) - {i["key"] for i in issues}
assert not missing and not extra, (missing, extra)
titles = [i["title"] for i in issues]
dup = {t for t in titles if titles.count(t) > 1}
assert not dup, dup
json.dump(issues, open("issues.json", "w"), indent=1)
print(len(issues), "issues,", sum(1 for i in issues if i["parent"]), "sub-issues")
