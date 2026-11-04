# sitecore-find-content

**See some text on a page and want to know which component and field it comes from? Ask, and get the answer in seconds.**

Paste the text and the page path. `sitecore-find-content` asks Sitecore
Experience Edge what that published page really renders, and tells you the
**component**, the **item** and the **field** (or **dictionary key**) that holds
it. No more clicking through the content tree or guessing in the Page Builder.

It is especially handy when you edit a field, publish, refresh — and nothing
changes. Usually the page reads from a different item than the one you edited:
a shared datasource under another page, a copied content tree, a component
GraphQL query that pulls fields from child items, or a dictionary entry instead
of a field.

```bash
npx sitecore-find-content --route /about-us --site contoso --text "You have a new account"
```

```
headless-main > AccountModal
    datasource: /sitecore/content/contoso/Home/About-Us/Data/Account Modal [AccountModal]

Searching for "You have a new account"

  headless-main > AccountModal
    item:  /sitecore/content/contoso/Home/Shared/Page Components/AccountModal [AccountModal]
    field: ModalTitle
    value: "You have a new account"
```

See [examples/output.txt](examples/output.txt) for a full run.

> **Not on npm yet?** Until the package is published, `npx sitecore-find-content`
> will not find it. Clone this repo and follow [SETUP.md](SETUP.md); every example
> here works with `node bin/find-content.mjs` in place of `npx sitecore-find-content`.

## What it does

- Lists every rendering on the route in page order, with its placeholder path,
  datasource item path and template.
- With `--text`, finds the item + field holding that text. It looks in:
  - page item fields,
  - rendering datasource fields,
  - items referenced from fields (multilists, droplinks),
  - items returned by a rendering's **Component GraphQL Query**,
  - the site **dictionary** (all pages of it).
- Matching ignores case, HTML tags and extra whitespace, so you can paste text
  straight from the browser.
- If the text is in none of those, it says so. That usually means the text is
  hard-coded, a code fallback for a dictionary key nobody authored, data from an
  API, or not published yet.
- Flags **internal links with an empty `href`**. Edge publishes a link to a
  missing or unpublished item as `href: ""`, which renders as a dead link.

It is read-only and only talks to the Edge GraphQL endpoint. Use it from the
command line, or [from your AI assistant](#use-it-from-an-ai-assistant-mcp) and
just ask.

## Use it from an AI assistant (MCP)

`sitecore-find-content mcp` runs an [MCP](https://modelcontextprotocol.io) server,
so Claude Code, Claude Desktop, Cursor, VS Code and other MCP clients can call it.
Then you ask in plain words:

> Where does "You have a new account" on /about-us come from?
> Is that label different on QA?
> Any dead links on the about-us page?

and the assistant answers with the item path and field to edit.

| Tool | Answers |
|---|---|
| `find_content` | Which item + field, or dictionary key, holds this text, and who fixes it |
| `list_renderings` | What is on the page, with datasource items and templates |
| `check_links` | Internal links that point at missing or unpublished items |
| `list_environments` | Which environments the server can query |

All tools are read-only.

### Configure

Add the server to your client's MCP config. For Claude Code, put this in
`.mcp.json` at your project root (Cursor: `.cursor/mcp.json`; Claude Desktop:
`claude_desktop_config.json`, same `mcpServers` block):

```json
{
  "mcpServers": {
    "sitecore-content": {
      "command": "npx",
      "args": ["-y", "sitecore-find-content", "mcp"],
      "env": {
        "SITECORE_SITE_NAME": "mysite",
        "SITECORE_ENVIRONMENTS": "qa=QA_CTX,uat=UAT_CTX"
      }
    }
  }
}
```

- **Context ids:** the server reads `.env` and `.env.local` from the folder the
  client starts it in (usually your project root), so `SITECORE_EDGE_CONTEXT_ID`
  is picked up there as the `default` environment. Keep ids in env files or your
  shell environment, not in a committed config file. `mcp --env-file <path>` adds
  another file (read first, so its values win), for example personal context ids
  kept outside the project.
- **More environments:** `SITECORE_ENVIRONMENTS` maps names the assistant can use
  to the env vars that hold each context id. With the example above, define
  `QA_CTX` and `UAT_CTX` in `.env.local`, and the assistant can compare QA with UAT.
- Context ids never appear in tool output. `list_environments` only says whether
  each one is set.

From a clone instead of npm, see [SETUP.md](SETUP.md#6-use-it-from-your-ai-assistant).

### How is this different from the Sitecore Marketer MCP?

Sitecore's [Marketer MCP](https://doc.sitecore.com/sai/en/users/sitecoreai/sitecore-marketer-mcp-server.html)
can list a page's components with their datasource items, and it does far more:
creating pages, personalization, A/B tests, brand kits and briefs.
`sitecore-find-content` is narrower, built around one question: where does this
text come from?

| | sitecore-find-content | Marketer MCP |
|---|---|---|
| Dictionary entries | Yes | No dictionary tool |
| Dead internal links (empty `href`) | Yes | No |
| What it reads | **Published** content on Edge, which is what visitors see | Content in the authoring system, which may not be published yet |
| Compare environments (QA, UAT) | Yes, by name | One tenant per sign-in |
| Access needed | An Edge context id; read-only | Sitecore sign-in; it can also create, edit, move and delete content |

They work well together: use this tool to find the item and field, and the
Marketer MCP to make the edit.

## Requirements

- Node.js 18 or later
- A Sitecore XM Cloud (SitecoreAI) site published to Experience Edge
- An Edge **context id** for the environment you want to inspect

## Running from a clone

**[SETUP.md](SETUP.md)** walks through it step by step: clone, `npm install`,
one settings file copied from [.env.example](.env.example), then the command
line and the AI assistant setup for Claude Code, Claude Desktop, Cursor and
VS Code, with troubleshooting.

## Configuration

The context id is read from an environment variable and never printed.
In a Sitecore Content SDK or JSS Next.js project it is usually already in
`.env.local`, so running the tool from the project root just works.

| Setting | Flag | Environment variable | Default |
|---|---|---|---|
| Context id | `--context-id-env NAME` (name of the variable) | `SITECORE_EDGE_CONTEXT_ID` | — |
| Site | `--site` | `SITECORE_SITE_NAME`, `NEXT_PUBLIC_DEFAULT_SITE_NAME` | — |
| Language | `--lang` | `NEXT_PUBLIC_DEFAULT_LANGUAGE` | `en` |
| Edge URL | `--edge-url` | `SITECORE_EDGE_URL` | `https://edge-platform.sitecorecloud.io` |
| Env file | `--env-file path` | — | `.env`, `.env.local` if present |

Variables already set in the environment win over env files.

Checking several environments:

```bash
STAGING_CTX=... npx sitecore-find-content --route /about-us --site contoso --context-id-env STAGING_CTX
```

## Options

```
--route <path>            Route path without the language, e.g. /about-us (required)
--text <text>             Text to locate
--site <name>             Site name
--lang <code>             Language
--context-id-env <NAME>   Env var holding the Edge context id
--env-file <path>         Env file to load
--edge-url <url>          Edge base URL
--json                    Print the result as JSON
-h, --help                Show help
-v, --version             Show the version
```

Exit codes: `0` success, `1` usage or request error, `2` route not published.

**Git Bash on Windows** rewrites `/about-us` into a file path. Run with
`MSYS_NO_PATHCONV=1`; the tool detects the rewritten path and tells you.

## Using it as a library

```js
import { collectRenderings, findTextInRoute } from 'sitecore-find-content';
import { createEdgeClient, fetchLayout } from 'sitecore-find-content/edge';

const query = createEdgeClient(process.env.SITECORE_EDGE_CONTEXT_ID);
const item = await fetchLayout(query, 'contoso', '/about-us', 'en');
const route = item.rendered.sitecore.route;
const renderings = collectRenderings(route.placeholders);
const matches = findTextInRoute(route, renderings, 'Contact us', item.path, (id) => id);
```

## How it works

1. `layout(site, routePath, language)` returns the same layout JSON your head
   app renders, including each rendering's `dataSource` and resolved `fields`.
2. Each datasource and referenced item id is resolved to its path and template
   with one batched `item(path: "<id>")` query.
3. The fields are walked recursively. The nearest object that represents an item
   (an `id` plus `fields`, `path` or `children`) is reported as the owner, so a
   match inside a referenced item points at that item, not the datasource.
4. The dictionary is read with `site.siteInfo.dictionary`, following pagination.

## Limitations

- Edge serves **published** content only, and there can be a short delay after a
  publish.
- Personalized variants are not resolved; you see the default content.
- Items in a component GraphQL query result that do not include an `id` are
  shown by field path rather than by item path. Add `id` to the query to fix it.
- Text produced by the head app (hard-coded strings, code fallbacks, API data)
  cannot be found, by design. "Not found" is itself a useful answer.

## Development

```bash
npm install
npm test
```

Tests run against a saved layout fixture in `test/fixtures`, and the MCP tests
start the real server against a local fake Edge endpoint, so they need no
Sitecore access.
