<div align="center">

# GitProfile

**Use several GitHub accounts on one computer. Push with the right one in a single command.**

[![npm version](https://img.shields.io/npm/v/gitprofile.svg)](https://www.npmjs.com/package/gitprofile)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/node/v/gitprofile.svg)](https://nodejs.org)
[![GitHub stars](https://img.shields.io/github/stars/chsrajavarma8/gitprofile.svg?style=social)](https://github.com/chsrajavarma8/gitprofile)

</div>

```bash
gitprofile push work-account
gitprofile push personal-account main
```

GitProfile remembers each of your GitHub accounts (username, email, SSH key). When you push, it uses that account's SSH key, sets the commit identity, checks that GitHub recognises the key as that account, and then pushes. You never edit `~/.ssh/config` by hand or juggle `git config user.email` again.

---

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Commands](#commands)
- [Configuration](#configuration)
- [Supported operating systems](#supported-operating-systems)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [FAQ](#faq)
- [Contributing](#contributing)
- [License](#license)

## Features

- **Several accounts, one machine.** Add as many GitHub accounts as you like, each with its own email and SSH key.
- **Push as any account.** Run `gitprofile push <username>` and the right key and identity are used.
- **Wrong-account protection.** Before pushing, GitProfile asks GitHub which account the key belongs to and stops if it isn't the one you asked for.
- **SSH set up for you.** It generates ed25519 keys, reuses keys you already have, and adds `Host github.com-<username>` aliases. It always asks first, keeps a backup, and never overwrites a key or an entry you wrote yourself.
- **Per-repository accounts.** Run `gitprofile connect <username>` once and that repository always commits and pushes as that account.
- **HTTPS too.** Repositories with `https://` remotes are pushed over SSH with the right key automatically, or you can use HTTPS through your Git credential manager with `--https`.
- **Clear errors.** Wrong key, missing repository, no access, no commits, bad branch, rejected push or no network each get a plain explanation and the next step to take.
- **Small.** Three dependencies: Commander, Chalk and Inquirer.

## How it works

```text
gitprofile push alice
   │
   ├─ finds profile "alice"        (~/.gitprofile/config.json)
   ├─ sets user.name / user.email  (this repository only)
   ├─ ssh -T git@github.com        → "Hi alice!"  ✔ the key really is alice's
   └─ git push  with  GIT_SSH_COMMAND="ssh -i ~/.ssh/gitprofile_alice_ed25519 -o IdentitiesOnly=yes"
```

GitProfile passes the key straight to git for each push, so pushing works even if you decline the SSH config alias. The alias (`git@github.com-alice:owner/repo.git`) is a convenience, so plain `git push`, `git pull` and other tools also use the right key.

## Installation

You need **Node.js 22.13 or newer**, **Git**, and the **OpenSSH client** (`ssh` and `ssh-keygen`).

### One-line install (Windows)

In **Command Prompt**:

```bat
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.ps1 | iex"
```

Or in **PowerShell**:

```powershell
irm https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.ps1 | iex
```

The installer checks your tools, downloads GitProfile from this repository, installs it, and confirms that it runs. It never closes your window or installs anything else. To read the script before running it:

```powershell
irm https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.ps1 -OutFile install.ps1; notepad install.ps1
```

To uninstall, run this in PowerShell (your profiles and SSH keys are kept):

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.ps1))) -Uninstall
```

### From npm

```bash
npm install -g gitprofile
gitprofile version
```

### From GitHub (without npm publishing)

```bash
git clone https://github.com/chsrajavarma8/gitprofile.git
cd gitprofile
npm install
npm install -g .      # or: npm link
gitprofile version
```

### Windows

1. Install [Node.js LTS](https://nodejs.org) and [Git for Windows](https://git-scm.com/download/win).
2. OpenSSH ships with Windows 10 and 11. Check it with `ssh -V`. If it's missing, add **OpenSSH Client** under *Settings → System → Optional features*.
3. In PowerShell or Windows Terminal, run `npm install -g gitprofile`.

**Or use the installer script.** It checks Node.js, Git and OpenSSH, installs GitProfile, and confirms it runs. From the downloaded project folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1              # install from this folder
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Source npm  # install from npm
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Uninstall   # remove (profiles and keys are kept)
```

The script never installs anything besides GitProfile. If a prerequisite is missing, it tells you how to install it.

### macOS

1. `brew install node git` (OpenSSH is built in), or use the installers from nodejs.org and git-scm.com.
2. Run `npm install -g gitprofile`.

### Linux

1. Install Node.js 22+ from [NodeSource](https://github.com/nodesource/distributions), `nvm`, or your distribution, plus `git` and `openssh-client`.
   - Debian/Ubuntu: `sudo apt install git openssh-client`
   - Fedora: `sudo dnf install git openssh-clients`
2. Run `npm install -g gitprofile`. If you get `EACCES`, use `nvm` or [fix npm's global folder](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally) instead of `sudo`.

## Quick start

```bash
# 1. Add your accounts (each gets its own SSH key)
gitprofile add alice --email alice@example.com
gitprofile add alice-work --email alice@company.com

# 2. Add each public key to the matching GitHub account (shown after "add"),
#    at https://github.com/settings/ssh/new, then check it:
gitprofile verify alice
gitprofile verify alice-work

# 3. In a repository: link it once, then push
cd ~/projects/company-app
gitprofile connect alice-work          # uses the existing "origin" remote
gitprofile push                        # pushes as alice-work

# ...or choose the account on each push
gitprofile push alice
gitprofile push alice main
```

### Terminal demo

```text
$ gitprofile add alice --email alice@example.com
? Name shown on your commits: Alice
? Which SSH key should this account use? Generate a new key for this account (recommended)
→ Creating a new ed25519 key. You can protect it with a passphrase (recommended) or leave it empty.
✔ Created SSH key /home/alice/.ssh/gitprofile_alice_ed25519

GitProfile can add this SSH alias so git@github.com-alice:owner/repo.git URLs use this account's key:
    # >>> gitprofile: alice >>>
    Host github.com-alice
      HostName github.com
      User git
      IdentityFile /home/alice/.ssh/gitprofile_alice_ed25519
      IdentitiesOnly yes
    # <<< gitprofile: alice <<<
? Add to /home/alice/.ssh/config? (a backup is kept) Yes
✔ SSH alias github.com-alice configured in /home/alice/.ssh/config
✔ Profile alice added.

Add this public key to the GitHub account "alice":

  ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA... alice@example.com

  1. Sign in to GitHub as alice
  2. Open https://github.com/settings/ssh/new
  3. Paste the key above (it starts with "ssh-"), give it a title, and save
```

```text
$ gitprofile list
Your GitHub Profiles:

1. alice (Default, Current)
   Alice <alice@example.com>
   key: /home/alice/.ssh/gitprofile_alice_ed25519
2. alice-work
   Alice Smith <alice@company.com>
   key: /home/alice/.ssh/gitprofile_alice-work_ed25519

Current Profile: alice
```

```text
$ gitprofile push alice-work
→ Pushing main to company/app as alice-work (profile from argument)
To github.com:company/app.git
   3f2a1c9..8b7d0e4  main -> main
✔ Pushed main to company/app as alice-work.
```

## Commands

| Command | What it does |
|---|---|
| `gitprofile` | Show the welcome screen and command list |
| `gitprofile add <username>` | Add an account: email, commit name, SSH key, optional SSH alias |
| `gitprofile use <username>` | Make an account current. Inside a repository, that repository commits and pushes as it |
| `gitprofile push [username] [branch]` | Push as an account (default: the repository's linked account, then current, then default) |
| `gitprofile connect <username> [repo]` | Check a GitHub repository exists and is reachable, then point the remote at it |
| `gitprofile verify [username]` | Check GitHub accepts the key and that it belongs to that account |
| `gitprofile list` (`ls`) | List accounts |
| `gitprofile current` | Show the current and default account, plus this repository's settings |
| `gitprofile default <username>` | Set the default account |
| `gitprofile remove <username>` (`rm`) | Remove an account. SSH keys are never deleted |
| `gitprofile help [command]` | Help for any command |
| `gitprofile version` (`-v`) | Show the version |

### `add` options

| Option | Meaning |
|---|---|
| `-e, --email <email>` | Commit email (asked if omitted) |
| `-n, --name <name>` | Commit name (default: the username) |
| `-g, --generate` | Generate `~/.ssh/gitprofile_<username>_ed25519`. If that file already exists, it is reused, never overwritten |
| `-k, --key <path>` | Use an existing private key |
| `--no-passphrase` | Generate the key without a passphrase (for automation) |
| `-d, --default` | Make this the default account |
| `--no-ssh-config` | Don't offer the `~/.ssh/config` alias |
| `-y, --yes` | Accept prompts, including editing `~/.ssh/config` |

Without a terminal (scripts or CI), GitProfile never edits `~/.ssh/config` unless you pass `--yes`, and it fails with a message naming the missing flag instead of waiting for input.

### `push` options

| Option | Meaning |
|---|---|
| `-r, --remote <name>` | Remote to push to (default: the branch's upstream, else `origin`) |
| `--force-with-lease` | Safe force-push |
| `--https` / `--ssh` | Override the transport saved by `connect` |
| `--no-verify` | Skip the "which account is this key?" check (saves one SSH round trip) |

The first push of a branch sets its upstream, like `git push -u`.

### `connect` options

| Option | Meaning |
|---|---|
| `[repo]` | `owner/repo`, an HTTPS URL or an SSH URL. Default: the current remote |
| `-r, --remote <name>` | Remote to set (default `origin`; created if missing) |
| `--https` | Use `https://<username>@github.com/owner/repo.git` and your credential manager |
| `--no-verify` | Don't contact GitHub |

`connect` also sets this repository's `user.name` and `user.email` and records the account in `git config gitprofile.profile`.

## Configuration

| File | Contents |
|---|---|
| `~/.gitprofile/config.json` | Profiles: username, name, email and the **path** to the SSH key. Permissions are `600` on Linux/macOS |
| `~/.ssh/gitprofile_<username>_ed25519` | Keys GitProfile generated |
| `~/.ssh/config` | `Host github.com-<username>` blocks between `# >>> gitprofile` markers, only if you agreed |
| `~/.ssh/config.gitprofile-<time>.bak` | A backup made before each change to `~/.ssh/config` |
| `.git/config` of each repository | `user.name`, `user.email`, `gitprofile.profile`, `gitprofile.transport` |

Environment variables:

| Variable | Purpose |
|---|---|
| `GITPROFILE_HOME` | Use another folder instead of `~/.gitprofile` |
| `GITPROFILE_SSH_DIR` | Use another SSH folder instead of `~/.ssh` (ssh is then run with `-F <dir>/config`) |
| `GITPROFILE_SSH_BIN` | Use another ssh program (a path, or a JSON array such as `["ssh","-v"]`) |
| `GITPROFILE_DEBUG` | Print stack traces for unexpected errors |
| `NO_COLOR` | Turn off colours |

## Supported operating systems

| OS | Status |
|---|---|
| **Windows 11** | ✅ Tested: the full automated test suite passes (Node.js 26.12, Git 2.56, Windows OpenSSH), and real `ssh` was checked against github.com |
| **Linux** | ⚠️ Designed for it, but **not yet tested**. The included GitHub Actions workflow runs the suite on Ubuntu |
| **macOS** | ⚠️ Designed for it, but **not yet tested**. The included GitHub Actions workflow runs the suite on macOS |

If you run it on Linux or macOS, please report how it went in an issue.

## Security

- **No passwords or tokens.** GitProfile never asks for, stores or sends GitHub passwords or personal access tokens. HTTPS mode leaves credentials to your OS credential manager.
- **Private keys stay put.** Only the path to a key is stored. GitProfile only ever prints the `.pub` file, and it never uploads anything.
- **Never overwrites keys.** Key generation refuses to run if a file already exists, and `remove` never deletes key files.
- **Asks before editing `~/.ssh/config`.** GitProfile keeps a timestamped backup, edits only its own marked blocks, and leaves any `Host` entry you wrote yourself alone.
- **Tight permissions.** On Linux and macOS, the config is `600` and keys are tightened to `600` if they're readable by others, since ssh refuses those anyway.
- **Validated input.** Usernames, emails, branch names, remote names and repository names are checked before reaching git, and options can't be smuggled in as branch names.
- **No shell.** Commands run as argument lists, never through a shell string. The one exception is git's `GIT_SSH_COMMAND`, whose values are single-quote-escaped.

## Troubleshooting

**`Authentication failed: GitHub did not accept the SSH key`**
The public key isn't on that GitHub account. Run `cat ~/.ssh/gitprofile_<username>_ed25519.pub` (or `type` on Windows), add it at https://github.com/settings/ssh/new while signed in as that user, then run `gitprofile verify <username>`.

**`The key for "a" logs in to GitHub as "b"`**
You added the public key to the wrong GitHub account. GitHub allows each key on only one account. Delete it from account `b` and add it to `a`.

**`Could not verify GitHub's SSH host key`**
The first time you connect, ssh asks you to trust github.com. Run `ssh -T git@github.com` and answer `yes` only if the fingerprint matches [GitHub's published fingerprints](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints).

**`Repository not found`**
Check the `owner/repo` spelling. GitHub also reports private repositories as "not found" to accounts that can't access them, so make sure you're using the right profile.

**`does not have write access`**
That account can read the repository but can't push to it. Ask the owner to add it as a collaborator, or push with another profile.

**`Could not connect to GitHub` / port 22 blocked**
Some networks block SSH. GitHub accepts SSH on port 443. Add this to `~/.ssh/config`:

```text
Host github.com
  Hostname ssh.github.com
  Port 443
  User git
```

**`Push rejected: the remote branch has commits you do not have`**
Run `git pull --rebase`, then `gitprofile push` again.

**Asked for my passphrase twice**
`push` connects once to confirm the account, then once to push. Load the key into `ssh-agent` (`ssh-add <key>`) to enter the passphrase only once, or use `--no-verify`.

**Old commits show the wrong author**
GitProfile sets the identity for *future* commits, and warns before pushing commits authored with another email. To fix the last commit: `git commit --amend --reset-author --no-edit`.

**`UNPROTECTED PRIVATE KEY FILE` (Windows)**
Right-click the key → Properties → Security, and make sure only your user has access. Keys generated by GitProfile already have correct permissions.

## FAQ

**Does it change my global git config?**
Only if you run `gitprofile use <username> --global`. Everything else is per repository.

**Can I keep using plain `git push`?**
Yes. After `gitprofile connect`, the remote uses the account's SSH alias, so `git push`, `git pull` and IDEs use the right key.

**Can two profiles share one SSH key?**
No. GitHub attaches each key to exactly one account, so GitProfile stops you from doing this.

**What about GitLab or Bitbucket?**
GitProfile 1.0 manages GitHub accounts only. It refuses non-GitHub remotes rather than guessing.

**Does it work with GitHub Enterprise?**
Not in 1.0.

**How do I uninstall?**
Run `npm uninstall -g gitprofile`. Then delete `~/.gitprofile` and, if you like, the marked blocks in `~/.ssh/config`. Your keys stay where they are.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). In short:

```bash
git clone https://github.com/chsrajavarma8/gitprofile.git
cd gitprofile
npm install
npm test
```

The tests run the real CLI against real git and `ssh-keygen`, and use a fake GitHub SSH endpoint (`test/helpers/fake-github-ssh.mjs`). They never touch your own `~/.ssh` or accounts.

## License

[MIT](LICENSE)
