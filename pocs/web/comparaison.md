# React vs Svelte vs Angular — POC Comparison

This document compares **React**, **Svelte** and **Angular** based on the implementation of the **same proof of concept (POC)** with each technology, in order to select the stack for the web interface of the project: an automation platform similar to **IFTTT** and **Zapier**.

---

## Results Overview

| Criteria | React | Svelte | Angular | Advantage |
|---|:---:|:---:|:---:|:---:|
| Vulnerabilities (`npm audit`) | 0 | 0 | 0 | Equal |
| Build time | 149 ms | 397 ms | Not measured | React |
| Build size | 156 kB | 84 kB | 476 kB (raw) | Svelte |
| Number of dependencies | 359 | 139 | 64 | Angular |
| Lighthouse – Performance | 100% | 100% | 100% | Equal |
| Lighthouse – Accessibility | 100% | 100% | 100% | Equal |
| Lines of code | 80 | 90 | 114 | React |
| Documentation | Clear and easy to get started with | Clear, but less extensive | Many tutorials use outdated syntax | React |
| Flow library | React Flow (xyflow team) | Svelte Flow (xyflow team) | ngx-vflow (single maintainer) | React / Svelte |

---

## Differences Between React, Svelte and Angular

### Where all three stacks are equal

- **Security:** No vulnerabilities reported by `npm audit` on any stack.
- **Performance and accessibility:** All three reached 100% on Lighthouse for performance and accessibility.

### React

- **Build speed:** Fastest measured build (149 ms), approximately **2.7 times faster** than Svelte (397 ms).
- **Code volume:** Fewest lines of code for the same POC (80, compared with 90 for Svelte and 114 for Angular).
- **Documentation:** Clear, easy to get started with, and the most extensive of the three.
- **Flow library:** React Flow is maintained by the xyflow team.
- **Drawback:** Highest number of dependencies (359).

### Svelte

- **Build size:** Smallest build (84 kB), approximately **46% smaller** than React (156 kB).
- **Dependencies:** 139 dependencies, approximately **61% fewer** than React.
- **Flow library:** Svelte Flow is also maintained by the xyflow team.
- **Drawbacks:** Slowest measured build (397 ms) and less extensive documentation than React.

### Angular

- **Dependencies:** Fewest dependencies of the three (64).
- **Modern syntax:** The POC uses recent Angular syntax (signals, `@if`). However, many tutorials still show `*ngIf` and modules (`NgModule`), which are no longer the recommended approach. This makes learning resources less reliable.
- **Flow library:** ngx-vflow is maintained by a single person, which is a risk for the long-term sustainability of the project.
- **Drawbacks:** Largest build (476 kB raw) and most lines of code (114).

---

## Why React for the Web Interface

The web interface of an IFTTT/Zapier-like platform has to manage many screens and interactions: user accounts, service connections, creation and configuration of automations (actions and reactions), and lists of active automations. In this context, React is the best choice for the following reasons:

1. **Reliable flow library.** Building automations visually requires a node-based editor. React Flow is maintained by the xyflow team, which ensures long-term support. Angular's equivalent, ngx-vflow, depends on a single maintainer.
2. **More extensive and up-to-date documentation.** The interface will contain many features. React's documentation makes it easier to implement them, solve problems and onboard new team members. Angular's learning resources often show syntax that is no longer recommended.
3. **Faster builds.** The interface will be rebuilt many times during development. React had the fastest measured build, which gives the team quicker feedback.
4. **More concise code.** React needed the fewest lines of code for the same POC. Over a large interface, this makes the code easier to read and maintain.
5. **Mature ecosystem.** React has a large community and many maintained libraries for common needs such as routing, forms, data fetching and UI components.
6. **No loss in quality.** React matches Svelte and Angular on security, performance and accessibility, so choosing React has no cost on these points.

Svelte's smaller build and Angular's lower number of dependencies are real advantages. However, with all three stacks already scoring 100% on Lighthouse performance, these gains have little impact on the user experience of this project.

---

## Conclusion

All three stacks gave equivalent results on security, performance and accessibility. Svelte produces the lightest build and Angular has the fewest dependencies. React offers the fastest build, the most concise code, the most extensive documentation and a flow library backed by a dedicated team.

**React is therefore the recommended stack for the web interface of the project.**