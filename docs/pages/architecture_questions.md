# Architecture questions {#architecture_questions}

[TOC]

At the Plan milestone, each member identifies a significant technical question
to investigate. At the Final milestone, each member explains the architectural
decision that came out of it: the need, the alternatives, the evidence, the
decision, its trade-offs and the observed result.

This page states the questions. They are not answered yet: each one says why it
matters, which alternatives will be compared and how the answer will be
decided.

| Member | Question | Linked to |
| ------ | -------- | --------- |
| Savinien | How do we execute workflows outside the API without losing work, and change the execution capacity? | ENG-ASYNC, ENG-RETRY |
| Titouan | How do we model a workflow so that its structure and its key paths are validated when it is saved? | Workflow engine |
| Enzo | Which form of builder stays usable with a keyboard and a screen reader, and is built from the catalogue served by the server? | Web client, WCAG AA |
| Arthur | How do we run the product on Kubernetes so that it survives the loss of a server instance, with its configuration and secrets outside the images? | SYS-K8S, SYS-SECRETS |

## Savinien: executing workflows outside the API {#question_runners}

**Why it matters.** Workflow runs are the slowest and least predictable work of
the product. Executed in the API process, they share its event loop, memory,
connections, failures and deployments, and the API slows down when the
automations are busy.

**Alternatives.** Runs executed in the API process; worker threads in the API
process; separate runners fed by a queue, with BullMQ on Redis or pg-boss on
PostgreSQL; on Kubernetes, a pool of runners or one Job per run.

**How it will be decided.** The API latency is measured while runs that do CPU
work are executed, once in the API and once in the runners. A runner is stopped
with runs waiting and then restarted, and another one is killed in the middle
of a run: no run may be lost or executed twice. BullMQ and pg-boss are compared
on the same scenario.

**Starting hypothesis.** Separate runners, described in @ref workflow_runners.

## Titouan: the workflow model {#question_workflow_model}

**Why it matters.** The subject bounds workflows (one optional condition, two
branches that do not merge, any number of reactions) and requires that
references such as `{{ trigger.subject }}` outside the keys declared by a node
are rejected when the workflow is saved, and that substitution never evaluates
user code. The model decides how simple this validation is, and how the engine,
the builder and the persistence read the same workflow.

**Alternatives.** The workflow stored as one JSON document, or as rows (one per
node and one per edge); validation by a JSON schema, by code in the server, or
both; key paths resolved by a template library or by our own resolver limited
to data.

**How it will be decided.** A set of valid and invalid workflows (condition
nested, branch merging, key path to an undeclared key, five reactions) is
validated by each candidate model, and the code and queries needed to save,
validate and load a workflow are compared.

## Enzo: the form of the builder {#question_builder}

**Why it matters.** The builder is the only screen that exists in the web
client alone, and the most complex one. The subject leaves its form free but
asks for it to be justified, and the web client must meet WCAG AA, which a
canvas does not meet by default.

**Alternatives.** A canvas with React Flow, chosen in @ref web_selection; a
list of steps; a form-based wizard; the forms of each node generated from the
catalogue served by the server, or written by hand.

**How it will be decided.** The same workflow is built with each form using
the keyboard only and with a screen reader, and the time and the problems are
recorded. Lighthouse and axe are run on each form.

## Arthur: running on Kubernetes {#question_kubernetes}

**Why it matters.** SYS-K8S asks for the product to run on a cluster with
several server replicas, to keep answering when one is deleted, and to take its
configuration and secrets from cluster objects. Several replicas of the server
also run the hooks several times, so it changes how hooks are scheduled.

**Alternatives.** A local cluster (kind, k3d, minikube) or a managed one;
plain manifests or Helm charts; Kubernetes Secrets or an external secrets
manager; the hooks running in every replica with a lock, in a single replica,
or in the runners.

**How it will be decided.** The product is deployed on each candidate cluster,
a server pod is deleted while a client polls the API, and the responses are
counted. The hooks are checked to detect each event once with three replicas.
