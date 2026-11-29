"""Creates labels, issues, sub-issue links and dependencies. Resumable through state.json."""
import json, os, subprocess, sys, time

REPO = "Savapitech/AREA"
STATE = "state.json"
issues = json.load(open("issues.json"))
state = json.load(open(STATE)) if os.path.exists(STATE) else {"issues": {}, "subs": [], "deps": [], "labels": []}


def save():
    json.dump(state, open(STATE, "w"), indent=1)


def api(method, path, payload=None, tries=6):
    for attempt in range(tries):
        cmd = ["gh", "api", "-X", method, path]
        if payload is not None:
            cmd += ["--input", "-"]
        p = subprocess.run(cmd, input=json.dumps(payload) if payload is not None else None,
                           capture_output=True, text=True)
        if p.returncode == 0:
            return json.loads(p.stdout) if p.stdout.strip() else {}
        err = p.stderr + p.stdout
        if "rate limit" in err.lower() or "abuse" in err.lower():
            wait = 60 * (attempt + 1)
            print(f"rate limited, waiting {wait}s", flush=True)
            time.sleep(wait)
            continue
        raise RuntimeError(f"{method} {path}: {err.strip()[:400]}")
    raise RuntimeError(f"{method} {path}: still rate limited")


# Labels
COLORS = {"P0": "b60205", "P1": "d93f0b", "P2": "c5def5"}
wanted = sorted({l for i in issues for l in i["labels"]})
existing = {l["name"] for l in api("GET", f"repos/{REPO}/labels?per_page=100")}
for name in wanted:
    if name in existing or name in state["labels"]:
        continue
    color = COLORS.get(name, "0e8a16" if name.startswith("sprint") else "1d76db")
    api("POST", f"repos/{REPO}/labels", {"name": name, "color": color})
    state["labels"].append(name); save()
    print("label", name, flush=True)

# Issues
for i in issues:
    if i["key"] in state["issues"]:
        continue
    r = api("POST", f"repos/{REPO}/issues", {
        "title": i["title"], "body": i["body"], "assignees": i["assignees"],
        "labels": i["labels"], "milestone": i["milestone"],
    })
    state["issues"][i["key"]] = {"number": r["number"], "id": r["id"]}
    save()
    print(f"{i['key']} -> #{r['number']} {i['title']}", flush=True)
    time.sleep(2)

# Sub-issues
for i in issues:
    if not i["parent"] or i["key"] in state["subs"]:
        continue
    parent = state["issues"][i["parent"]]["number"]
    api("POST", f"repos/{REPO}/issues/{parent}/sub_issues", {"sub_issue_id": state["issues"][i["key"]]["id"]})
    state["subs"].append(i["key"]); save()
    print(f"sub {i['key']} under #{parent}", flush=True)
    time.sleep(1)

# Dependencies: "blocked by", or a line in the body when the API is not available
for i in issues:
    if not i["deps"] or i["key"] in state["deps"]:
        continue
    number = state["issues"][i["key"]]["number"]
    try:
        for d in i["deps"]:
            api("POST", f"repos/{REPO}/issues/{number}/dependencies/blocked_by",
                {"issue_id": state["issues"][d]["id"]}, tries=2)
            time.sleep(1)
        how = "blocked_by"
    except RuntimeError as e:
        print("dependencies API failed, writing them in the body:", str(e)[:200], flush=True)
        refs = ", ".join(f"#{state['issues'][d]['number']}" for d in i["deps"])
        api("PATCH", f"repos/{REPO}/issues/{number}", {"body": i["body"] + f"\nBlocked by {refs}."})
        how = "body"
    state["deps"].append(i["key"]); save()
    print(f"deps {i['key']} ({how})", flush=True)

print("DONE", len(state["issues"]), "issues,", len(state["subs"]), "sub-issues,", len(state["deps"]), "with dependencies", flush=True)
