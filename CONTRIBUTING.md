# Contributing to GitProfile

Thanks for helping. Bug reports, test reports from other operating systems, documentation fixes and code are all welcome.

## Reporting a bug

Open an issue with:

- your OS and version, plus the output of `node --version`, `git --version` and `ssh -V`
- the command you ran and its full output, with any private details replaced (never paste a **private** key)
- what you expected to happen

Run with `GITPROFILE_DEBUG=1` to include a stack trace for unexpected errors.

## Development setup

```bash
git clone https://github.com/chsrajavarma8/gitprofile.git
cd gitprofile
npm install
npm link           # makes your working copy the global `gitprofile`
npm test
```

## Project layout

```text
bin/gitprofile.js        entry point
src/index.js             command definitions (Commander) and error handling
src/commands/            one file per command
src/services/profile.js  reading and writing profiles
src/services/resolve.js  which profile a command acts as
src/services/ssh.js      keys, ~/.ssh/config, ssh authentication checks
src/services/git.js      git calls
src/utils/               config paths, validation, terminal output, errors
test/                    unit and end-to-end tests
```

## Tests

`npm test` runs everything with Node's built-in test runner. The end-to-end tests:

- run the real CLI, real `git` and real `ssh-keygen`
- point `GITPROFILE_HOME`, `GITPROFILE_SSH_DIR` and `GIT_CONFIG_GLOBAL` at a temporary folder, so your own setup is never touched
- replace GitHub with `test/helpers/fake-github-ssh.mjs`, which accepts keys listed in a JSON file, answers `ssh -T` like GitHub does, and serves local bare repositories

New features and bug fixes need a test.

## Guidelines

- Keep dependencies minimal. Prefer Node's standard library.
- Never run commands through a shell. Pass argument arrays to `spawn` / `spawnSync`.
- Never overwrite or delete SSH keys, and never change `~/.ssh/config` without asking.
- Errors meant for users are `GitProfileError`s with a message and a hint saying what to do next.
- Don't claim support for a platform in the docs until it has been tested there.

## Pull requests

1. Fork the repository and create a branch.
2. Make your change, with tests.
3. Run `npm test`.
4. Add an entry under an `Unreleased` heading in `CHANGELOG.md`.
5. Open the pull request and describe what changed and how you tested it.

By contributing, you agree that your contributions are licensed under the MIT License.
