# XGo Documentation

[![Documentation CI workflow](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![Code coverage](https://codecov.io/gh/Nliver/xgo-website/branch/main/graph/badge.svg)](https://app.codecov.io/gh/Nliver/xgo-website)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)

This repository contains the tutorials, language reference, and website for
[XGo](https://github.com/goplus/xgo), a Go-compatible programming language.
Read the [English edition](content/docs/en) or the [Simplified Chinese edition](content/docs/zh-CN).

## Read the docs

- **New to XGo?** [Install XGo](content/docs/en/%28xgo%29/getting-started/installation.mdx) and [run your first program](content/docs/en/%28xgo%29/getting-started/hello-world.mdx).
- **Looking up syntax?** Browse the [language reference](content/docs/en/%28xgo%29/reference/language.mdx) or look up [strings, slices, maps, and structs](content/docs/en/%28xgo%29/reference/types.mdx).
- **Coming from Go?** [Build a project with Go and XGo](content/docs/en/%28xgo%29/interoperability/go.mdx).
- **Learning by doing?** Follow the [language tour and learning path](content/docs/en/%28xgo%29/tutorials/language-tour.mdx) or explore [engineering](content/docs/en/%28xgo%29/applications/engineering.mdx), [STEM education](content/docs/en/%28xgo%29/applications/stem-education.mdx), and [data science](content/docs/en/%28xgo%29/applications/data-science.mdx).

## Run locally

Install Git and the latest stable Node.js release (26.0.0 or later). Node.js includes npm.
Clone the website repository and enter its root directory.

```sh
git clone https://github.com/Nliver/xgo-website.git
cd xgo-website
```

If you use nvm, run `nvm install node` and `nvm use node`. CI tests against Node.js 26.x.
Install the dependencies and start the development server.

```sh
npm ci
npm run dev
```

Open the [documentation](http://localhost:3000/docs). Edit an MDX file in
[content/docs](content/docs) to see your changes in the browser.

The global changelog at `/changelog` opens the XGo release history. Select a
project to read its stable GitHub Releases and expand a version for the notes.
The directory pins five projects and ranks the rest by stable releases since January 1 UTC in the bundled snapshot. Ties favor the most recent release.
Agents can discover the directory from /llms.txt and read full notes at /changelog.md or request the HTML URL with an Accept: text/markdown header. Both forms support the project query and numbered pages.
The server shares each project's results across languages and pages. The first
visit to that project after one hour refreshes its history. Readers wait up to
two seconds for the refresh, then see cached releases and any pages already
fetched. Concurrent readers share the same refresh. After a failed refresh,
the next visit can retry once a minute has passed.
The server can use a `GITHUB_TOKEN` for authenticated requests. If GitHub is
unavailable on startup, readers can still browse the bundled release history.
Run `node scripts/update-release-snapshot.mjs` to refresh that history from GitHub.

To preview a production build, stop the development server with Ctrl+C and run
the following commands from the same directory.

```sh
npm run build
npm start
```

## Architecture

The site is a TypeScript application built with Next.js and Fumadocs. Authors
write pages in MDX (Markdown with React components) and set their order with
`meta.json` files. Fumadocs loads the pages into one collection. The Next.js
App Router uses that collection to render the site, serve full-text search,
and export the same pages as Markdown. Each page links to the upstream files
and Git revision used to write it.

```text
xgo-website/
├── content/
│   ├── docs/                  # MDX tutorials, reference pages, and navigation
│   ├── glossary.json          # Documentation terminology
│   └── sources.json           # Upstream files and revisions for each page
├── app/                       # Next.js routes
│   ├── (home)/                # Landing page
│   ├── docs/                  # Documentation pages and layout
│   ├── api/search/            # Full-text search
│   └── llms.mdx/              # Per-page Markdown exports
├── components/mdx.tsx         # Components available in MDX
├── lib/source.ts              # Shared Fumadocs content collection
├── proxy.ts                   # HTML and Markdown content negotiation
├── scripts/                   # Content checks, examples, and upstream sync
├── tests/                     # Site tests and coverage reporting
├── upstream-sync/             # Upstream baseline and change reports
└── .github/workflows/         # CI and upstream review workflows
```

## Check a change

| Command | What it checks |
| --- | --- |
| `npm run check:docs` | Page structure, navigation, links, terminology, and source records. |
| `npm run check:examples` | Runs the tutorial programs with XGo and compares their output with the docs. Install XGo or set `XGO_BIN` to its executable for this check. |
| `npm run lint` and `npm run types:check` | ESLint rules and TypeScript types. |
| `npm run test:coverage` | Site and maintenance script tests. Writes the combined report to `coverage/lcov.info`. |

## License

This repository is licensed under the [Apache License 2.0](LICENSE).

## Core frameworks

The main framework versions are pinned in `package.json` and
[package-lock.json](package-lock.json).

- Next.js `16.4.6`
- React `19.3.1`
- Fumadocs Core and UI `16.19.7`, with Fumadocs MDX `15.6.4`
- Tailwind CSS `4.3.5`
