# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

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

### Tested on

- Windows 11 (Node.js 26.12, Git 2.56, Windows OpenSSH). Linux and macOS are not yet verified; the included CI workflow covers them.

[1.0.0]: https://github.com/chsrajavarma8/gitprofile/releases/tag/v1.0.0
