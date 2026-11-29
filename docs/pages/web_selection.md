# Web client technology selection {#web_selection}

[TOC]

This document is the web part of the front-end technology selection asked by
the Plan milestone; the mobile part is @ref mobile_selection. It lists the
technologies we considered for the web client, the criteria we evaluated them
against, security included, the comparison we performed and its results, and
the final choice with its justification. Every measured claim comes from a
proof of concept committed in the repository and can be reproduced with one
command (see @ref web_selection_evidence). Claims that come from documentation
rather than from a measure are marked as such.

**Short answer.** The web client will use **React** with TypeScript, built by
Vite, and its workflow builder will use **React Flow**. The builder is the part
of the product that exists in the web client only, and React Flow is the most
used and best maintained graph library of the four candidates, with documented
keyboard and screen reader support. The four members already write React.
Vue, Svelte and Angular were prototyped with the same scope and rejected for
this project. React produces the heaviest page of the four, which section 5
addresses.

## 1. What the web client has to do

| Requirement of the subject | Criterion |
| -------------------------- | --------- |
| The builder, where users assemble workflows and map data between nodes, is web only. Its form is free but justified. | Builder |
| Clients and server are built in parallel by different members, and the work must be distributed fairly. | Team |
| Both clients meet the AA level of WCAG, with an audit report. | Accessibility |
| Security is part of every technology selection. The web client shows data that comes from third party services. | Security |
| The OpenAPI description is the contract between the clients and the server. | API contract |
| Both clients are usable in at least two languages, on the whole main flow. | Internationalization |
| The web client supports common browsers and is responsive. | Performance |
| The complete product is buildable and runnable with Docker Compose. | Build |

Full-stack frameworks, which serve the pages from the server code base, are
discouraged by the subject. All four candidates below are client-side
libraries or frameworks built into static files, served apart from the NestJS
server.

## 2. Technologies considered

| Technology | Graph library of the builder | Prototyped by | Folder |
| ---------- | ---------------------------- | ------------- | ------ |
| **React 19** with Vite | React Flow (`@xyflow/react`) | Enzo | `pocs/web/react-poc/` |
| Vue 3 with Vite | Vue Flow (`@vue-flow/core`) | Arthur | `pocs/web/vue-poc/` |
| Svelte 5 with Vite | Svelte Flow (`@xyflow/svelte`) | Enzo | `pocs/web/svelte-poc/` |
| Angular 22 | ngx-vflow | Enzo | `pocs/web/angular-poc/` |

Other options were studied without a prototype:

| Technology | Why it was not prototyped for this project |
| ---------- | ------------------------------------------ |
| Next.js, Nuxt, SvelteKit | Full-stack frameworks with server rendering, which the subject discourages. Their client part is React, Vue or Svelte, already prototyped. |
| A form-based builder without a graph library | Possible with any candidate. A workflow has one condition with two branches, which a graph shows directly; the graph library is part of what is compared. |

## 3. Criteria

| Criterion | Weight | How it is evaluated |
| --------- | -----: | ------------------- |
| Builder | 20 | Maturity and maintenance of the graph library, and its accessibility. |
| Team | 15 | How many members already know the technology. |
| Accessibility | 10 | Lighthouse accessibility score of the login page, and keyboard and screen reader support of the canvas (documentation). |
| Security | 20 | Known vulnerabilities of the production dependencies, number of production packages, protection against injected HTML. |
| API contract | 5 | Can a typed client be generated from the OpenAPI description. From documentation. |
| Internationalization | 10 | Maintained tooling to translate and switch the language. From documentation, not prototyped. |
| Performance | 10 | Size of the JavaScript and CSS sent to the browser, and Lighthouse performance score. |
| Build | 10 | Build time and constraints on the build environment. |

## 4. Comparison performed

### 4.1 Method

Each prototype implements the same two screens:

| Screen | Content |
| ------ | ------- |
| Login | Email and password form with labels and an error announced by `role="alert"`, checked locally. It does not call the server. |
| Builder | A canvas with a trigger, a condition and two reactions on its two branches, the nodes can be moved and connected. |

The script `pocs/web/run.sh` builds the four prototypes in the same Docker
image (`node:24-bookworm-slim`), measures the build and the files produced,
counts the production packages and runs `npm audit` on them, then serves each
build and runs Lighthouse 12 on its login page. The results below come from
its run of 2026-11-29 on an Apple M4 Pro (`pocs/web/results.md`).

### 4.2 Builder

| | React Flow | Svelte Flow | Vue Flow | ngx-vflow |
| --- | --- | --- | --- | --- |
| Maintained by | xyflow, a company | xyflow, same core as React Flow | One maintainer | One maintainer |
| Maintainers on npm | 2 | 2 | 1 | 1 |
| Downloads, last week | 20,817,834 | 371,438 | 1,111,385 | 27,676 |
| Keyboard and screen reader support | Documented (accessibility guide) | Shares the core of React Flow, no guide found | Announced on its home page | Not found |

The builder is the largest and most specific screen of the web client, and the
graph library is the dependency it rests on. React Flow is used about twenty
times more than the next one, by a company whose product it is, and it
documents how its nodes and edges are reached and moved with the keyboard and
announced by screen readers. Vue Flow and ngx-vflow each rest on a single
maintainer.

### 4.3 Team

All four members write React; the web client can be shared between them from
the first sprint. Arthur built the Vue prototype and Enzo the Svelte and Angular
ones, for this comparison.

### 4.4 Measures

| Measure | React | Vue | Svelte | Angular |
| --- | ---: | ---: | ---: | ---: |
| Build (ms) | 836 | 1370 | **475** | 1701 |
| JavaScript and CSS (kB) | 475 | **228** | 253 | 465 |
| Same, gzipped (kB) | 151 | **76** | 81 | 134 |
| Production packages | 26 | 39 | 37 | **25** |
| Known vulnerabilities in production packages | 0 | 0 | 0 | 0 |
| Lighthouse performance, login page | 85 | **98** | 97 | 84 |
| Lighthouse accessibility, login page | 100 | 100 | 100 | 100 |

- **Size and performance.** React and Angular send about twice as much code as
  Vue and Svelte. In the React prototype, the login page loads the graph
  library of the builder even though it does not show it, which explains most
  of its weight and its Lighthouse score. Loading the builder only when it is
  opened (`React.lazy`) is carried to the MVP. Lighthouse scores were measured
  once, on a local server, and vary by a few points between runs.
- **Dependencies.** All four have 25 to 39 production packages and no known
  vulnerability. Development tools are excluded: they are not sent to the
  browser.
- **Build.** All four build in under two seconds. Angular 22 requires Node.js
  24.15 or newer, which the local Node.js 24.11 of one member did not satisfy;
  building in a pinned Docker image avoids it.

### 4.5 Accessibility

The four login pages reach 100 in Lighthouse accessibility: labels, contrast
and the error announced with `role="alert"` do not depend on the framework.
Lighthouse does not test a canvas the way a keyboard user meets it, so the
difference is in the graph library (section 4.2): only React Flow documents
keyboard and screen reader support. The audit of the builder with a keyboard
and a screen reader is carried to the MVP.

### 4.6 Security

- **Dependencies.** `npm audit` reports no known vulnerability in the
  production packages of any prototype (section 4.4).
- **Injected HTML.** The web client shows data that comes from third party
  services, such as email subjects. React, Vue and Svelte escape every value
  they render, and insert raw HTML only through an explicit escape hatch
  (`dangerouslySetInnerHTML`, `v-html`, `{@html}`) that code review can search
  for. Angular also escapes by default, and sanitizes the HTML it is asked to
  insert. From documentation.
- **Token handling.** No candidate decides where the session token lives; that
  is a decision of the MVP, the same for all four.

Angular is slightly ahead with its built-in sanitizer. The four are otherwise
equal on this criterion.

### 4.7 API contract and internationalization

Not prototyped; from documentation.

- OpenAPI Generator produces a TypeScript client usable by the four candidates,
  and an Angular-specific one.
- React has react-i18next, Vue has vue-i18n, maintained by the Vue team, and
  Svelte relies on community libraries. Angular's built-in internationalization
  produces one build per language, so switching the language from the page
  needs a reload or a third party library.

## 5. Final choice

**Choice: React, with React Flow for the builder.**

| Criterion | Weight | React | Vue | Svelte | Angular | Evidence |
| --------- | -----: | ----: | --: | -----: | ------: | -------- |
| Builder | 20 | 5 | 3 | 4 | 2 | Section 4.2 |
| Team | 15 | 5 | 2 | 2 | 2 | Section 4.3 |
| Accessibility | 10 | 5 | 3 | 4 | 3 | Section 4.5 |
| Security | 20 | 4 | 4 | 4 | 5 | Section 4.6 |
| API contract | 5 | 4 | 4 | 4 | 4 | Section 4.7, documentation |
| Internationalization | 10 | 4 | 5 | 3 | 3 | Section 4.7, documentation |
| Performance | 10 | 3 | 5 | 5 | 3 | Section 4.4 |
| Build | 10 | 5 | 4 | 5 | 3 | Section 4.4 |
| **Weighted score out of 100** | | **89** | **72** | **76** | **62** | Sum of weight times score, divided by 5 |

React wins on what only the web client has to do: the builder rests on the most
used and best maintained graph library, the only one that documents its
keyboard and screen reader support, and all four members can work on it.

**Why not Svelte.** The lightest and fastest to build, with a graph library
from the same team as React Flow. It loses on the team, nobody uses it, and on
the maturity of its ecosystem: its graph library is used fifty times less than
React Flow and its internationalization rests on community libraries.

**Why not Vue.** The smallest page and the best Lighthouse score, and an
official internationalization library. Its graph library rests on one
maintainer, and one member knows Vue.

**Why not Angular.** The fewest production packages and a built-in sanitizer.
Its graph library has one maintainer and a few tens of thousand downloads a
week, its internationalization needs a build per language, it produces one of
the two heaviest pages, and nobody in the group uses it.

**Accepted drawbacks.**

- The heaviest page of the four, about twice the size of Vue and Svelte, until
  the builder is loaded on demand.
- React is a library, not a framework: routing, data fetching and forms are
  libraries to choose and keep up to date.

**Carried to the MVP from this study.**

- Load the builder on demand, and measure the login page again.
- Audit the builder with the keyboard and a screen reader, and record it in the
  accessibility report.
- Generate the TypeScript client from the OpenAPI description of the server.
- Choose and set up react-i18next.

## 6. Practical evidence {#web_selection_evidence}

Docker, Node.js and Google Chrome are needed.

```sh
./pocs/web/run.sh
```

The command builds the four prototypes in `node:24-bookworm-slim`, serves each
build, runs Lighthouse on it, and writes `pocs/web/results.md` and the
Lighthouse reports `pocs/web/lighthouse-*.json`. Numbers change slightly from
one run to another; the order does not.

| Evidence | Where |
| -------- | ----- |
| React prototype | `pocs/web/react-poc/` |
| Vue prototype | `pocs/web/vue-poc/` |
| Svelte prototype | `pocs/web/svelte-poc/` |
| Angular prototype | `pocs/web/angular-poc/` |
| Measurement script | `pocs/web/run.sh` |
| Results of the run quoted here | `pocs/web/results.md` |

Each prototype also starts on its own with `npm ci` then `npm run dev`.

## 7. Exploration by member

| Member | Web exploration |
| ------ | --------------- |
| Enzo | React, Svelte and Angular prototypes, and a first comparison (`pocs/web/comparaison.md`). |
| Arthur | Vue prototype. |
| Savinien | Measurement script and this document. |

## 8. Sources

- [React Flow, accessibility](https://reactflow.dev/learn/advanced-use/accessibility)
- [Vue Flow](https://vueflow.dev/)
- [ngx-vflow](https://www.ngx-vflow.org/)
- [React, common components and dangerouslySetInnerHTML](https://react.dev/reference/react-dom/components/common)
- [Vue, security best practices](https://vuejs.org/guide/best-practices/security)
- [Svelte, the html tag](https://svelte.dev/docs/svelte/@html)
- [Angular, security](https://angular.dev/best-practices/security)
- [npm download counts API](https://api.npmjs.org/downloads/point/last-week/@xyflow/react)
