# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- `install.sh` and `install.ps1` now install the latest published release by default instead of whatever is on `main`. Pin a version with `GITPROFILE_REF=v1.1.0` / `-Ref v1.1.0`, or opt in to unreleased code with `GITPROFILE_REF=main` / `-Ref main`. (#10)
- `gitprofile push` sets the repository's commit identity only after the push succeeds. A push stopped by the secret scan, the account check or a git error no longer changes `user.name` / `user.email`. (#8)

### Fixed

- `gitprofile add --alias` checks the nickname before creating a key or saving the profile, so a rejected nickname leaves nothing behind. (#7)
- The secret scan checks every commit being pushed instead of only the newest 500, and reports secrets that were added and later deleted alongside secrets still in files. (#9)

## [1.1.0] - 2026-12-10

### Added

- `install.sh`: one-line installer for macOS and Linux.
- `SECURITY.md` with a private way to report vulnerabilities.

### Changed

- Install commands, the `install.ps1`/`install.sh` help text and the `package.json` homepage now point to this GitHub repository. The separate project website was retired.
- CI uses `actions/checkout@v7` and `actions/setup-node@v7`.

### Removed

- The project website (`site/`) and its GitHub Pages deployment.
- Dependabot version updates. Dependencies are now reviewed and updated by hand.

### Security

- `git`, `ssh` and `ssh-keygen` are run from absolute paths found on `PATH`, never from the current folder or relative `PATH` entries. A cloned repository containing its own `git.exe` or `ssh.exe` can no longer get it run on Windows.
- Remote host names must be plain host names; values such as `-oProxyCommand=...` that ssh could read as options are rejected.
- `~/.ssh/config` is now written atomically (temporary file, then rename), so a crash can't leave it half-written.
- The push check now also catches `.env` files (not `.env.example`) and npm, Google API, Stripe live, Anthropic and GitLab tokens.
- A malformed `GITPROFILE_SSH_BIN` gives a clear error instead of a crash.
- CI runs with read-only repository permissions.

## [1.0.0] - 2026-12-10

First public release.

### Added

- `gitprofile add <username>`: add a GitHub account with an email, a commit name and an SSH key. Can generate a new ed25519 key or reuse an existing one.
- Optional `Host github.com-<username>` SSH alias in `~/.ssh/config`. GitProfile asks first, keeps a timestamped backup, uses marked blocks, and never edits entries you wrote yourself.
- `gitprofile push [username] [branch]`: push with the account's key and identity. Works with SSH, SSH-alias and HTTPS remotes, sets the upstream on first push, and supports `--force-with-lease`.
- Wrong-account protection: before each push, GitProfile checks which GitHub account the key logs in as.
- A warning before pushing commits authored with a different email.
- `gitprofile connect <username> [repo]`: check a repository exists and is reachable, then set the remote (SSH alias, SSH, or HTTPS with `--https`) and the repository's identity.
- `gitprofile use`, `list`, `current`, `default`, `remove`, `verify`, `help` and `version`.
- Plain-language errors for unknown profiles, missing keys, authentication failures, wrong-account keys, missing repositories, missing write access, no commits, invalid branches, rejected or protected pushes, host-key problems and network failures.
- Non-interactive use: GitProfile fails with a message naming the missing flag instead of waiting for input, and never edits `~/.ssh/config` without `--yes`.
- An automated test suite: unit tests, plus end-to-end tests against real git and ssh-keygen with a fake GitHub SSH endpoint.

- Windows: git uses the same OpenSSH as `gitprofile verify`, so passphrase prompts and the Windows ssh-agent work when pushing.
- A wrong key passphrase is reported as such, not as a rejected key.
- `.gitignore` blocks SSH keys and credentials from being committed.

- Security: GitHub's official SSH host keys are built in and checked on every connection, so there is no "trust this host?" prompt and a fake server is refused.
- Security: before each push, new commits are scanned for private keys, access tokens and key-named files (override with `--allow-secrets`).
- Security: a key is never created without a passphrase unless `--no-passphrase` is given.
- Nicknames: `gitprofile alias <username> <nickname>`, then `gitprofile push <nickname>`.

### Requirements and testing

- Node.js 22.13 or newer, Git and OpenSSH.
- Automated tests pass on Windows, macOS and Ubuntu with Node.js 22.13, 22 and 24. Used day to day on Windows 11.

[1.1.0]: https://github.com/chsrajavarma8/gitprofile/releases/tag/v1.1.0
[1.0.0]: https://github.com/chsrajavarma8/gitprofile/releases/tag/v1.0.0
