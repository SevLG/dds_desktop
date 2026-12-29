# DDS Desktop (proof of concept)

A graphical app for the SciLifeLab Data Delivery System. It is a layer on top of
[`dds_cli`](https://github.com/ScilifelabDataCentre/dds_cli): the app starts `dds` commands in the
background and shows the result. It never talks to the DDS API or the storage itself, so encryption,
retries and access checks are the CLI's.

## Get started

Requires Node.js and Python 3.10 or later. Developed on macOS. Windows should work but is not tested
yet, see [Limitations](#limitations).

```sh
npm install         # Electron
npm run setup-cli   # installs ../dds_cli in .venv (or from PyPI if there is no such folder)
npm start
npm test            # tests for reading the CLI output
```

The server is chosen on the login page: **Local** (default) or **Dev**. Production and Testing are
commented out in `src/main/settings.js` during the proof of concept.

### Using the local backend

Start it with `docker compose up` in `dds_web/`. Log in as e.g. `unituser_1` / `password`; the
one-time code is in mailcatcher, <http://localhost:1080>. The backend blocks
login after a few attempts per hour (the limit is set to 10, but each attempt counts twice). To reset
it locally: `docker restart dds_backend`.

The backend refers to the storage as `weedmini`, its name inside Docker. `cli/dds_app.py` handles that,
so nothing has to be added to `/etc/hosts`.

## What it does

| In the app | Runs |
| --- | --- |
| Log in with one-time code, log out | `dds auth login`, `dds auth logout` |
| Your name and role (decides what is shown) | `dds user info` |
| List and search projects | `dds ls --json` |
| Create project | `dds project create` |
| Browse files | `dds data ls --tree --size --json` |
| Upload files and folders | `dds data put` |
| Download everything or a selection | `dds data get` |

The app starts the CLI through `cli/dds_app.py`, which adapts it to run without a terminal: how the
password is read, how progress is drawn on Windows, the name of the local storage, and new attempts if
the server refuses the connection. `dds_cli` itself is not changed.

The rest of the CLI has a place in the app marked "TBD", which shows the command to use instead.

Downloads are saved in `Downloads/DDS` unless changed. Each download gets its own folder there,
with the CLI's own name: `DataDelivery_<time>_<project>_download/files/`.

## How it works

An Electron app has two parts. The **main process** is a Node.js program that can start programs and
read files. The **renderer** is a web page in a window. For security the page can do nothing except
call the functions listed in `preload.js`.

```
renderer/ (page)  →  preload.js  →  main/ipc.js  →  main/cli/  →  dds
 buttons, forms      the bridge     checks input     runs the CLI
```

| File in `src/main/` | |
| --- | --- |
| `cli/runner.js` | Starts `dds` |
| `cli/parse.js` | Reads its output. **Look here first if a new CLI version breaks the app** |
| `cli/login.js` | Answers the login prompts |
| `cli/transfers.js` | Uploads and downloads |
| `cli/commands.js` | All other commands |
| `cli/locate.js` | Finds the CLI (`DDS_CLI_PATH` overrides) |
| `features.js` | Tabs and menu items, who sees them, and if they are ready |

To add a feature: add a function in `commands.js`, expose it in `ipc.js` and `preload.js`, create a
view in `src/renderer/views/`, connect the view in `project.js` (tabs) or `main.js` (sidebar), and
set `ready: true` in `features.js`.

Good to know:

- The password is sent through stdin, so it is not visible in the process list, and it is not saved.
- The session token is saved per server in the app's data directory, not in `~/.dds_cli_token`.
  Being logged in to the app and in the terminal are therefore independent.
- Logs, settings and temporary encrypted files are in the same directory
  (macOS: `~/Library/Application Support/dds-desktop`). Temporary files of failed uploads are kept in
  `staging/` for troubleshooting and have to be deleted by hand.

## Limitations

- **Windows is not tested.** One known difference: Cancel stops a transfer at once, while on macOS and
  Linux the files in progress are finished first.
- **Most output is meant for people, not programs.** Only the lists have `--json`. Progress, errors,
  user info and the new project's ID are read from text, and can break if the text changes. JSON
  output for these in the CLI would make the app much more robust.
- The total progress is an estimate: all files count the same, regardless of size.
- Decryption has no percentage, since the CLI does not report any progress for that step.
- Listing files makes one request per folder, which is slow for projects with many folders.
- A wrong one-time code means starting over with the password, as in the CLI.

## Packaging (not done)

Users should not need Python or a terminal. The plan would be to build `cli/dds_app.py` to an executable
with PyInstaller (once per operating system, as for the CLI's releases) and include it with e.g.
electron-builder as `cli/dds` (`cli/dds.exe`) in the app's resources, where `locate.js` looks for it.
The CLI's own executables do not have the adaptations in `dds_app.py`. Apps for macOS and Windows also
need to be signed (Apple Developer account, Windows certificate), or users get security warnings.
