# Planning

The task breakdown of the project is written here and pushed to GitHub by a script.

| File | Content |
| ---- | ------- |
| `tasks.py` | Tasks and sub-tasks: owner, priority, sprint, estimate, dependencies. Checks that no task depends on a later one and that sub-tasks add up to their parent. |
| `texts.py` | Title and description of each GitHub issue. |
| `build_issues.py` | Builds `issues.json` from the two files above. |
| `create_issues.py` | Creates the labels, the issues, the sub-issue links and the "blocked by" dependencies through the GitHub API. Resumable: what is created is recorded in `state.json`. |
| `schedule.py` | Gives every issue a start and a target date: one task at a time per member, inside its sprint, after the tasks it depends on. Writes `schedule.json`. |
| `set_project_fields.py` | Writes Start date, Target date, Estimate, Priority and Sprint into the GitHub Project, for its roadmap view. |

```sh
cd tools/planning
python3 tasks.py           # prints the table, with the issue numbers once created
python3 build_issues.py    # writes issues.json
python3 create_issues.py   # needs gh, logged in with the repo scope
python3 schedule.py        # writes schedule.json
python3 set_project_fields.py   # needs gh, logged in with the project scope
```

The table is published in the documentation: `docs/pages/task_breakdown.md`.
