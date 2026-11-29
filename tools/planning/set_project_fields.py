"""Writes the planning into the GitHub Project, for its roadmap view.

Creates the fields Start date, Target date, Estimate, Priority and Sprint when
they do not exist, then fills them for every issue created by create_issues.py.
Needs gh logged in with the project scope. Run schedule.py first.
"""
import contextlib, io, json, subprocess, time

OWNER, NUMBER = "Savapitech", 8
ns = {}
with contextlib.redirect_stdout(io.StringIO()):
    exec(open("tasks.py").read(), ns)
schedule = json.load(open("schedule.json"))
created = json.load(open("state.json"))["issues"]

info = {}
for tid, _, _, _, prio, sprint, days, _ in ns["TASKS"]:
    info[tid] = (prio, sprint, days)
    for i, (_, sdays) in enumerate(ns["SUBTASKS"].get(tid, []), 1):
        info[f"{tid}.{i}"] = (prio, sprint, sdays)


def gql(query, **variables):
    cmd = ["gh", "api", "graphql", "-f", f"query={query}"]
    for k, v in variables.items():
        cmd += ["-F" if isinstance(v, int) else "-f", f"{k}={v}"]
    for attempt in range(5):
        p = subprocess.run(cmd, capture_output=True, text=True)
        if p.returncode == 0:
            return json.loads(p.stdout)["data"]
        if "rate limit" in p.stderr.lower():
            time.sleep(60 * (attempt + 1))
            continue
        if "HTTP 50" in p.stderr:
            time.sleep(5 * (attempt + 1))
            continue
        raise RuntimeError(p.stderr.strip()[:500])
    raise RuntimeError("still rate limited")


project = gql("""query($o:String!,$n:Int!){organization(login:$o){projectV2(number:$n){id
  fields(first:50){nodes{... on ProjectV2FieldCommon{id name dataType}
  ... on ProjectV2SingleSelectField{options{id name}}}}}}}""", o=OWNER, n=NUMBER)["organization"]["projectV2"]
pid = project["id"]
fields = {f["name"]: f for f in project["fields"]["nodes"] if f}

WANTED = {
    "Start date": ("DATE", None),
    "Target date": ("DATE", None),
    "Estimate": ("NUMBER", None),
    "Priority": ("SINGLE_SELECT", ["P0", "P1", "P2"]),
    "Sprint": ("SINGLE_SELECT", [f"S{i}" for i in range(1, 8)]),
}
for name, (kind, options) in WANTED.items():
    if name in fields:
        continue
    opts = ""
    if options:
        opts = ", singleSelectOptions:[" + ",".join(f'{{name:"{o}",color:GRAY,description:""}}' for o in options) + "]"
    r = gql(f"""mutation{{createProjectV2Field(input:{{projectId:"{pid}",dataType:{kind},name:"{name}"{opts}}}){{
      projectV2Field{{... on ProjectV2FieldCommon{{id name}} ... on ProjectV2SingleSelectField{{options{{id name}}}}}}}}}}""")
    fields[name] = r["createProjectV2Field"]["projectV2Field"]
    print("field", name, flush=True)

# Project items of the issues, by issue number
items, cursor = {}, None
while True:
    after = f',after:"{cursor}"' if cursor else ""
    r = gql(f"""query{{node(id:"{pid}"){{... on ProjectV2{{items(first:100{after}){{pageInfo{{hasNextPage endCursor}}
      nodes{{id content{{... on Issue{{number}}}}}}}}}}}}}}""")["node"]["items"]
    for n in r["nodes"]:
        if n["content"]:
            items[n["content"]["number"]] = n["id"]
    if not r["pageInfo"]["hasNextPage"]:
        break
    cursor = r["pageInfo"]["endCursor"]

option = {name: {o["name"]: o["id"] for o in fields[name]["options"]} for name in ("Priority", "Sprint")}
updates = []
for key, c in created.items():
    item = items.get(c["number"])
    if not item:
        print("not in the project:", key, c["number"], flush=True)
        continue
    prio, sprint, days = info[key]
    values = [
        (fields["Start date"]["id"], f'{{date:"{schedule[key]["start"]}"}}'),
        (fields["Target date"]["id"], f'{{date:"{schedule[key]["target"]}"}}'),
        (fields["Estimate"]["id"], f"{{number:{days}}}"),
        (fields["Priority"]["id"], f'{{singleSelectOptionId:"{option["Priority"][prio]}"}}'),
        (fields["Sprint"]["id"], f'{{singleSelectOptionId:"{option["Sprint"][sprint]}"}}'),
    ]
    for fid, value in values:
        updates.append(f'updateProjectV2ItemFieldValue(input:{{projectId:"{pid}",itemId:"{item}",fieldId:"{fid}",value:{value}}}){{clientMutationId}}')

for start in range(0, len(updates), 8):
    batch = updates[start:start + 8]
    gql("mutation{" + " ".join(f"u{i}:{u}" for i, u in enumerate(batch)) + "}")
    print(f"{start + len(batch)}/{len(updates)} values written", flush=True)
    time.sleep(1)
print("DONE", flush=True)
