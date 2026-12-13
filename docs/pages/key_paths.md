# Key paths between nodes {#key_paths}

[TOC]

| Status | Date |
| ------ | ---- |
| Accepted | 2026-12-11 |

**Short answer.** A node passes data to the nodes after it through **key
paths**: `{{ node_name.outputKey }}`, written in the configuration of a later
node. The server checks every key path when the workflow is saved. The runner
replaces them with real values just before it executes each node. A field that
holds only one key path keeps the type of the value. A key path that has no
value makes the node fail with the list of the missing paths. Inserted values
are never read again as key paths.

## 1. Context

A workflow is only useful if its REActions can use what its Action detected.
For example, a Discord message can repeat the title of the GitHub issue that
started the run. Each node returns an **output**, an object whose keys are
declared by its type (`outputKeys`), and the following nodes need a way to
point at one of those keys in their own configuration.

The reference must:

- be typed by the user in any text field of the builder, mixed with plain text;
- point at one node of the workflow without ambiguity, even when the same
  operation is used twice;
- be checked before the workflow runs, so that a typo is reported at save time
  rather than in the middle of a run;
- never let data from a third party change what the workflow does.

## 2. Syntax

```text
{{ node_name.outputKey }}
```

| Part | Rule | Example |
| ---- | ---- | ------- |
| `node_name` | The `name` of a node in the same workflow: a lowercase letter, then lowercase letters, digits or `_`. Unique in the workflow. | `trigger`, `first_echo` |
| `outputKey` | One of the `outputKeys` declared by the type of that node. | `title`, `number` |
| Spaces | Allowed inside the braces, around the path. | `{{trigger.title}}`, `{{  trigger.title  }}` |

The node is referenced by its **name** and not by its type, so two instances
of the same operation (`first_echo`, `second_echo`) are never confused. The
builder offers the available key paths in a picker, so users rarely type them
by hand.

## 3. Validation when the workflow is saved

`WorkflowKeyPathValidator` (`backend/src/workflows/validators/`) reads every
string of every node configuration, including strings nested in arrays and
objects, and rejects the workflow with a `400 Bad Request` when:

| Case | Message |
| ---- | ------- |
| A node name does not follow the rule or is used twice | `Invalid node name: ...`, `Duplicate node name: ...` |
| `{{` is never closed | `Unclosed key path` |
| The text between the braces is not `node_name.outputKey` | `Invalid key path: ...` |
| The node does not exist | `Key path references an unknown node: ...` |
| The node is not an ancestor of the current node | `Node "..." is not accessible from node "..."` |
| The type of the node does not declare the key | `Unknown output key "..." on node "..."` |

The ancestor rule ensures that the referenced node has always run before the
node that reads it, on every path of the graph, including after a condition.

## 4. Substitution at run time

`substituteKeyPath(config, outputs)`
(`backend/src/workflows/keyPaths/substituteKeyPaths.ts`) receives the
configuration of the node about to run and the outputs of the nodes already
executed, keyed by node name. It returns a **new** configuration in which every
key path is replaced. `NodeInput.config` therefore never contains a key path
when a node executes.

### 4.1 Rules

| Situation | Result | Example, with `trigger` = `{ title: 'Fix login bug', number: 230 }` |
| --------- | ------ | ------- |
| No key path | The value is unchanged, whatever its type | `false` gives `false` |
| Key path mixed with text | Text. Strings are inserted as they are, objects and arrays as JSON, other values with `String()` | `'Issue #{{ trigger.number }}'` gives `'Issue #230'` |
| The field is only one key path | The value itself, **with its type** | `'{{ trigger.number }}'` gives `230`, a number |
| Several key paths in one text | All of them are replaced | `'{{ trigger.title }} #{{ trigger.number }}'` gives `'Fix login bug #230'` |
| Arrays and objects | Walked recursively, like the validator does | `{ embed: { title: '{{ trigger.title }}' } }` |
| The value is `undefined` or `null`, or the node has no output | The node fails, see 4.2 | `'{{ trigger.author }}'` |

Values that exist but are falsy (`0`, `''`, `false`) are valid values and are
inserted as such.

### 4.2 Missing values

The validator ensures that the key is **declared**, but a third party may still
leave it empty at run time. Sending `Issue : {{ trigger.title }}` to Discord as
is would hide the problem behind a run marked as succeeded. Instead, the
substitution collects every missing path of the configuration, each one once,
and throws a single `MissingKeyPathValueError`:

```text
MissingKeyPathValueError: No value for key path(s): trigger.title, trigger.author
```

Its `paths` property holds the same list, so the runner can store it with the
node result. All the missing paths are reported at once, so the user can fix
them all in one go.

### 4.3 Security: inserted values are never evaluated

Values come from third parties: an issue title is written by anyone who can
open an issue. The substitution is a single pass of `String.replace` over the
configuration. The text it inserts is not read again, and the recursion walks
the configuration only, never the outputs. An issue titled
`{{ other_node.token }}` is therefore sent as this exact text, and it can never
read another output.

### 4.4 The configuration stored in the database is never modified

The same stored configuration is used by every run of the workflow. The
substitution builds new objects and arrays and never writes to its input, so
the next run starts again from the original key paths.

## 5. Contract with the runner

For each node, in the order of the graph (see @ref workflow_runners):

```ts
const outputs: Record<string, NodeOutput> = {};

// for each node of the run:
try {
  const config = substituteKeyPath(node.config, outputs);
  outputs[node.name] = await nodeType.execute({ config, event, userId });
} catch (error) {
  // MissingKeyPathValueError: the node and the run fail,
  // error.paths is stored with the node result.
}
```

The outputs are keyed by **node name**, the same name that key paths use.

## 6. Alternatives considered

| Alternative | Why it was rejected |
| ----------- | --------------------- |
| Reference the node by its operation (`{{ github.issue_opened.title }}`) | Ambiguous when the same operation is used twice in a workflow. |
| Reference the node by its UUID | Correct, but unreadable and impossible to type in the builder. |
| A template engine (Handlebars, Mustache) | Loops, conditions and helpers that the product does not need, a larger attack surface, and its own escaping rules to learn. |
| Always produce text | Nodes that expect a number or a boolean would receive `'230'` or `'false'`. |
| Leave a missing key path in the text | The REAction would send `{{ ... }}` to the third party and the run would look successful. |
| Replace with an empty string when the value is missing | Same silent error, with a message that is harder to notice. |
| Several passes until no key path is left | Data from a third party could inject key paths and read other outputs. |

## 7. How it is verified

`backend/src/workflows/keyPaths/substituteKeyPaths.spec.ts` covers every rule
of section 4: configuration without key paths, one or several key paths in a
text, spaces inside the braces, type kept for a single key path, objects
written as JSON, nested objects and arrays, falsy values, no evaluation of
inserted values, original configuration unchanged, missing key, missing node,
`null` value, each missing path listed once, and the error message.

```sh
cd backend
npm test -- src/workflows/keyPaths
```
