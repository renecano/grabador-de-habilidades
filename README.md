# Grabador de habilidades (skill recorder)

You do a task in the browser once while explaining it out loud. The recorder turns it into a skill in `SKILL.md` format that another agent can run with different values. The interface is in Spanish.

**Demo:** https://grabador-de-habilidades.vercel.app

![The page with the practice portal, the recording panel and the generated skill](docs/captura.png)

## What it includes

| Piece | What it does | Where it lives |
| --- | --- | --- |
| Web | Demo with a practice portal, skill editor and download | `web/`, deployed on Vercel |
| Chrome extension | Records on any site, from the side panel | `extension/`, downloaded from the web page |
| Compiler | Turns actions and narration into `SKILL.md` and `steps.json` | `src/core/` |
| Runner | Repeats the task with Playwright | `src/runner/run.mjs`, shipped inside each skill |

The web page alone cannot record other sites, because the browser isolates each page. That is why the extension exists. The deployed demo covers the full cycle (record, edit, replay and download) inside the practice portal.

## Try it

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. Voice works in Chrome and Edge; in other browsers you narrate in writing.

To use the extension, run `npm run build:extension`, open `chrome://extensions`, turn on developer mode and load the `dist-extension` folder.

## Use a skill

Each download is a folder:

```
registrar-pedido-portal/
├── SKILL.md
└── scripts/
    ├── run.mjs
    ├── steps.json
    └── package.json
```

Copy it to `~/.claude/skills/` for Claude Code or to `~/.openclaw/workspace/skills/` for OpenClaw. It can also be run without an agent:

```bash
cd scripts && npm install && npx playwright install chromium && cd ..
node scripts/run.mjs --set cliente='Café Tres Ríos' --set cantidad=9
```

The script answers in JSON. It exits with 0 if it finished, 1 if data is missing, 2 if a step failed and 3 if it needs permission. When a step fails it provides the screenshot and the exact point, and `SKILL.md` asks the agent to continue from there with its own browser tools.

## How it decides

- **Which step each sentence explains.** Each sentence goes to the step that was starting or to the next one. The first one, if it sounds like a goal ("voy a…", I'm going to…), describes the whole task.
- **Which values change.** Whatever is typed or selected becomes a parameter, unless you say it is fixed ("siempre pongo lo mismo", I always enter the same). You can correct it with a checkbox.
- **Which element to touch.** It uses the test attribute, the role with its accessible name, the label and, last, the position. If a button repeats in a table, it remembers the text of its row. If the element depends on a parameter, it never falls back to the position, so it doesn't touch another person's row.
- **When to ask for permission.** Clicks that pay, send, delete, confirm or publish stop the script until it receives `--yes`.

## Privacy

- Passwords, codes and card data are detected by the field's type and name. Their value is not saved; when running, it is passed in a `SKILL_<NAME>` variable. Detection is rule-based, so review the parameters before sharing a skill.
- The narration is kept, including any secret you say out loud.
- Transcription uses the browser's speech API. In Chrome, the audio goes through Google's service.
- The extension asks for access to sites when recording and only captures the chosen tab and the ones opened from it.
- The web page has no server or database.

## Polish with Claude (optional)

The web page can ask Claude (`claude-opus-5-6`) to rewrite the texts and better decide what changes. It uses the API key of whoever types it in, which goes straight from the browser to Anthropic and is not saved. Claude can only change texts and flags: it does not touch elements or values, and it cannot remove a permission. If the model refuses the request, the API retries it with another Claude model (`fallbacks`).

## Tests

```bash
npm test           # compiler, recorder, narration and polishing limits
npm run test:e2e   # real browser; first: npx playwright install chromium
```

The end-to-end tests record in the portal and on a site with a login using the extension, download the skill, unzip it and run it with other values. They also check that the password does not appear anywhere and that a change in the page produces a clear error. With `CHROMIUM_PATH`, an already installed Chromium is used.

The real microphone, Chrome's permission prompt and the call to the Anthropic API are not automated.

## Deployment

It is on Vercel and every push to `main` is published automatically. To deploy a copy, import it at [vercel.com/new](https://vercel.com/new): `vercel.json` already has the command, the output folder and the security headers. There are no environment variables.

## Known limits

- It does not record inside iframes, drag and drop, or keyboard shortcuts other than Enter and Escape.
- Uploaded files become a parameter with the path.
- Sites with CAPTCHA or two-step verification need a person, or an open session with `--profile` or `--cdp`.
- The extension is not published on the Chrome Web Store.
