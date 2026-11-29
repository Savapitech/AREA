# Architecture questions {#architecture_questions}

Each member investigates one architecture question, answered by the Final
milestone.

| Owner | Question | What we will test |
| ----- | -------- | ----------------- |
| Savinien | How do we run workflows outside the API without losing work? (see @ref workflow_runners) | API latency with runs in the API and in separate runners; a runner stopped then restarted, and one killed mid-run: no run lost or executed twice; BullMQ against pg-boss. |
| Titouan | How do we model a workflow so that its structure and its key paths are validated when it is saved? | A set of valid and invalid workflows (nested condition, merging branches, undeclared key path, five reactions) against a JSON document model and a relational one. |
| Enzo | Which form of builder stays usable with a keyboard and a screen reader? | The same workflow built with a canvas, a list of steps and a form wizard, using the keyboard only and a screen reader, then Lighthouse and axe. |
| Arthur | How do we run the product on Kubernetes so that it survives the loss of a server instance? | A server pod deleted while a client polls the API, counting failed responses; hooks running on three replicas, each event detected once. |
