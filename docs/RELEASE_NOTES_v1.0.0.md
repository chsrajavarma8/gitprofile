# GitProfile v1.0.0

The first public release of GitProfile: use several GitHub accounts on one computer and push with the right one in a single command.

```bash
npm install -g gitprofile
gitprofile add your-username --email you@example.com
gitprofile push your-username
```

## Highlights

- **`gitprofile push <username> [branch]`** pushes using that account's SSH key and sets the repository's commit identity.
- **Wrong-account protection.** Before pushing, GitProfile asks GitHub which account the key belongs to, and stops if the key was added to a different account.
- **SSH set up for you.** It generates ed25519 keys or reuses yours, and can add an SSH alias for each account. It always asks, keeps a backup, and never overwrites keys or entries you wrote.
- **`gitprofile connect <username> [repo]`** checks a GitHub repository exists, then links it to an account so plain `gitprofile push` (and `git push`) use the right one.
- Profile management: `use`, `list`, `current`, `default`, `remove` and `verify`.
- Plain-language errors for authentication failures, missing repositories, missing write access, missing commits, invalid branches, rejected pushes and network problems.

## Security

No passwords or tokens are stored. Private keys never leave your computer and are never printed. `~/.ssh/config` is changed only with your permission, and a backup is kept.

## Platform support

Tested on **Windows 11**. Linux and macOS are supported by design but not yet verified. The CI workflow runs the test suite there, and reports are welcome.

## Requirements

Node.js 22.13 or newer, Git, and the OpenSSH client.

See the [CHANGELOG](../CHANGELOG.md) for the full list.
