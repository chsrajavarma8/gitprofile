# GitProfile v1.1.0

A security-hardening release, with one-line installers for every platform. Nothing changes in how you use GitProfile.

**Windows (PowerShell)**
```powershell
irm https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.ps1 | iex
```

**macOS and Linux**
```bash
curl -fsSL https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.sh | sh
```

## Highlights

- **New macOS and Linux installer.** `install.sh` checks for Node.js 22.13+, npm, Git and OpenSSH, then installs the `gitprofile` command.
- **Install links point to GitHub.** The separate project website was retired. Every install command, the installers' help text and the package homepage now point to this repository.

## Security

- `git`, `ssh` and `ssh-keygen` are always run from absolute paths on `PATH`, never from the project folder. A cloned repository that contains its own `git.exe` or `ssh.exe` can no longer get it run on Windows.
- Remote host names that ssh could read as options, such as `-oProxyCommand=...`, are refused.
- `~/.ssh/config` is written atomically, so a crash can't leave it half-written.
- The pre-push secret check now also catches `.env` files (not `.env.example`) and npm, Google API, Stripe live, Anthropic and GitLab tokens.
- A malformed `GITPROFILE_SSH_BIN` gives a clear error instead of a crash.
- New `SECURITY.md` with a private way to report vulnerabilities.

## Maintenance

- CI runs with read-only repository permissions and uses `actions/checkout@v7` and `actions/setup-node@v7`.
- Dependabot was removed, and dependencies are now updated by hand. `@inquirer/prompts` stays on 8.x because 9.0 requires Node.js 22.22.2 or newer, while GitProfile supports Node.js 22.13.

## Requirements

Node.js 22.13 or newer, Git, and the OpenSSH client.

See the [CHANGELOG](../CHANGELOG.md) for the full list.
