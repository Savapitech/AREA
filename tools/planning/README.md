# Planning

The task breakdown of the project is written here and pushed to GitHub by a script.

| File | Content |
| ---- | ------- |
| `tasks.py` | Tasks and sub-tasks: owner, priority, sprint, estimate, dependencies. Checks that no task depends on a later one and that sub-tasks add up to their parent. |
| `texts.py` | Title and description of each GitHub issue. |
| `build_issues.py` | Builds `issues.json` from the two files above. |
| `create_issues.py` | Creates the labels, the issues, the sub-issue links and the "blocked by" dependencies through the GitHub API. Resumable: what is created is recorded in `state.json`. |

```sh
cd tools/planning
python3 tasks.py           # prints the table, with the issue numbers once created
python3 build_issues.py    # writes issues.json
python3 create_issues.py   # needs gh, logged in with the repo scope
```

The table is published in the documentation: `docs/pages/task_breakdown.md`.
