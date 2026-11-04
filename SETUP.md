# Setup from a clone

This takes about five minutes. At the end you can run the tool as a command, ask
your AI assistant about your Sitecore content in plain words, or both.

## 1. What you need

- **Node.js 18 or later.** Check with `node -v`.
- **Your site name** as configured in XM Cloud, for example `mysite`.
- **The Live Edge context id** for each environment you want to inspect. In a
  Content SDK or JSS project it is the `SITECORE_EDGE_CONTEXT_ID` value in
  `.env.local`. Otherwise copy it from the environment's developer settings in
  the XM Cloud Deploy portal. The Live id serves published content only, which is
  what your site shows.

## 2. Clone and install

```bash
git clone <repo url>
cd sitecore-find-content
npm install
```

The command line works without `npm install`, but the AI (MCP) server needs it.

## 3. Create your settings file

Copy `.env.example` to a file **outside any repository**, so your context ids are
never committed. A good place is your home folder:

```bash
cp .env.example ~/.sitecore-find-content.env
```

On Windows `cmd`: `copy .env.example %USERPROFILE%\.sitecore-find-content.env`.

Open it and fill in your values:

```bash
SITECORE_SITE_NAME=mysite
SITECORE_EDGE_CONTEXT_ID=<live context id>

# Optional: more environments, by name
SITECORE_ENVIRONMENTS=qa=QA_CTX,uat=UAT_CTX
QA_CTX=<qa live context id>
UAT_CTX=<uat live context id>
```

`SITECORE_EDGE_CONTEXT_ID` is the `default` environment. Each name in
`SITECORE_ENVIRONMENTS` points at the variable that holds that environment's id.

## 4. Check it works

Run this from the clone, using your file's full path:

```bash
node bin/find-content.mjs --env-file ~/.sitecore-find-content.env --route /
```

You should see `Page item: /sitecore/content/...` and the renderings on your home
page. If not, see [Troubleshooting](#troubleshooting).

## 5. Use it as a command

Find where a piece of text comes from:

```bash
node bin/find-content.mjs --env-file ~/.sitecore-find-content.env --route /about-us --text "Contact our team"
```

The README's examples start with `npx sitecore-find-content`, which downloads the
package from npm. From a clone, use `node bin/find-content.mjs` instead (or
`sitecore-find-content` after `npm link`, below); the options are the same. For
example, the README's

```bash
npx sitecore-find-content --route /about-us --site contoso --text "You have a new account"
```

is, from the clone:

```bash
node bin/find-content.mjs --env-file ~/.sitecore-find-content.env --route /about-us --site contoso --text "You have a new account"
```

`--env-file` supplies the context id (the clone has no `.env.local` of its own),
and `--site` overrides `SITECORE_SITE_NAME` from your settings file.

Check another environment by naming the variable that holds its id:

```bash
node bin/find-content.mjs --env-file ~/.sitecore-find-content.env --context-id-env QA_CTX --route /about-us --text "Contact our team"
```

Shorter options:

- **From your Sitecore project root,** drop `--env-file`: the tool reads the
  project's `.env.local`, which already has the context id.
- **As a global command,** run `npm link` once in the clone. Then
  `sitecore-find-content --route ...` works from any folder.
  `npm unlink -g sitecore-find-content` removes it.

## 6. Use it from your AI assistant

Register the MCP server once. Use **absolute paths**: AI clients do not expand `~`.
In the examples, replace `/path/to/sitecore-find-content` with your clone's path
and `/path/to/.sitecore-find-content.env` with your settings file. On Windows,
forward slashes work: `C:/Users/you/.sitecore-find-content.env`.

### Claude Code

```bash
claude mcp add --scope user sitecore-content -- node /path/to/sitecore-find-content/bin/find-content.mjs mcp --env-file /path/to/.sitecore-find-content.env
```

`--scope user` makes it available in all your projects without changing any of
them. Check it with `claude mcp get sitecore-content`; the status should be
**Connected**. Then **start a new session**: tools are loaded when a session starts.

### Claude Desktop

Edit the config file, then restart Claude Desktop:

- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "sitecore-content": {
      "command": "node",
      "args": [
        "/path/to/sitecore-find-content/bin/find-content.mjs",
        "mcp",
        "--env-file",
        "/path/to/.sitecore-find-content.env"
      ]
    }
  }
}
```

If the file already has an `mcpServers` block, add `sitecore-content` inside it.

### Cursor

Put the same `mcpServers` block in `~/.cursor/mcp.json` (all projects) or
`.cursor/mcp.json` (one project), then reload Cursor.

### VS Code (GitHub Copilot agent mode)

VS Code uses `servers` and a `type`. In `.vscode/mcp.json`, or your user MCP
configuration:

```json
{
  "servers": {
    "sitecore-content": {
      "type": "stdio",
      "command": "node",
      "args": [
        "/path/to/sitecore-find-content/bin/find-content.mjs",
        "mcp",
        "--env-file",
        "/path/to/.sitecore-find-content.env"
      ]
    }
  }
}
```

### Try it

Ask your assistant:

> Where does "Contact our team" on /about-us come from?
> Is it the same on qa?
> Which environments can you check?
> Any dead links on /about-us?

The assistant answers with the item path and field to edit, a dictionary key, or
"not found" (hard-coded text, a code fallback, API data, or not published yet).

## Updating

```bash
git pull
npm install
```

Then restart your AI client, or start a new session, to load the new version.

## Troubleshooting

| Problem | Fix |
|---|---|
| `SITECORE_EDGE_CONTEXT_ID is not set` | Pass `--env-file` with your settings file, or run from a project whose `.env.local` has it. |
| `No site name` | Set `SITECORE_SITE_NAME` in your settings file, or pass `--site`. |
| `No published route "/x"` | Check the path (no language prefix), the site name, and that the page is published to that environment. |
| `Edge GraphQL returned HTTP 404: check the context id` (or 401, 403) | The context id is wrong or incomplete. Copy the Live id again. |
| `--route looks like a file path` | You are in Git Bash. Run with `MSYS_NO_PATHCONV=1` in front of the command. |
| `npm run find-content` ignores the options | Windows PowerShell 5.1 drops `--`. Use `cmd`, PowerShell 7, or call `node bin/find-content.mjs` directly. |
| The assistant doesn't know the tools | Start a new session or restart the client after adding the server. In Claude Code, `claude mcp get sitecore-content` should say Connected. |
| `Cannot find package '@modelcontextprotocol/sdk'` | Run `npm install` in the clone. |
| `Environment "qa" has no context id` | Add the variable named in `SITECORE_ENVIRONMENTS` (for example `QA_CTX`) to your settings file. |
| An edit you just made is not found | Edge only has published content. Publish to that environment and try again after a short wait. |
