# GitProfile

Use several GitHub accounts on one computer, and push as any of them with one command:

```
gitprofile push your-username
```

## How it works

Each account you add gets its own SSH key, email and name. When you push, GitProfile:

1. checks with GitHub that the key really belongs to that account (so you never push as the wrong person),
2. pushes using only that account's key,
3. once the push succeeds, sets the project's commit name and email to that account.

Your keys stay on your computer. GitProfile never stores passwords or tokens.

## Security

- **Checks it's really GitHub.** GitHub's official server keys are built in. If the server doesn't match, for example because someone on your network is intercepting the connection, GitProfile stops before sending anything.
- **Never pushes as the wrong account.** Before each push it checks with GitHub which account the key belongs to.
- **Blocks leaked secrets.** Before each push it scans the new commits for private keys, `.env` files and access tokens (GitHub, AWS, Slack, npm, Google, Stripe, Anthropic, GitLab), and for files named like keys, and stops if it finds any.
- **Can't be tricked by a repository.** `git` and `ssh` are always run from your system, never from the project folder, and remote addresses that could smuggle in ssh options are refused.
- **Keys stay protected.** New keys get a passphrase unless you choose `--no-passphrase`. Key files are never uploaded, overwritten or deleted.
- **Asks before changing your SSH settings,** and keeps a backup.

## Install

You need **Node.js 22.13 or newer**, **Git** and **OpenSSH** (built into Windows 10/11, macOS and most Linux).

**Windows (Command Prompt)**
```
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.ps1 | iex"
```

**Windows (PowerShell)**
```powershell
irm https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.ps1 | iex
```

**macOS and Linux (Ubuntu, Debian, Fedora, Arch…)**
```bash
curl -fsSL https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.sh | sh
```

Then open a **new** terminal and check: `gitprofile version`

The installers install the latest published release. To pin a version use `GITPROFILE_REF=v1.1.0` (`install.sh`) or `-Ref v1.1.0` (`install.ps1`); to try unreleased code from `main`, use `GITPROFILE_REF=main` / `-Ref main`.

<details>
<summary>Need Node.js?</summary>

| System | Command |
|---|---|
| Windows | `winget install OpenJS.NodeJS.LTS` or download from https://nodejs.org |
| macOS | `brew install node` |
| Ubuntu / Debian | `curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh \| bash`, open a new terminal, then `nvm install 22` |
| Fedora | `sudo dnf install nodejs git openssh-clients` |

</details>

## First-time setup

**1. Add your account.** Type the name only, without `< >`.
```
gitprofile add your-username --email you@example.com
```
Choose **Generate a new key**. It prints a line starting with `ssh-ed25519`: that is your public key.

**2. Put the key on GitHub.** Sign in as that account, open https://github.com/settings/ssh/new, paste the line, choose **Authentication Key**, and save.

**3. Test it.**
```
gitprofile verify your-username
```
GitProfile already knows GitHub's official server keys, so there is no "trust this host?" question.

**4. Push.**

A project that is already on GitHub:
```
cd path/to/project
gitprofile push your-username
```

A new project (create an empty repository on GitHub first):
```
cd path/to/project
git init
gitprofile use your-username
git add .
git commit -m "First commit"
gitprofile connect your-username your-username/repo-name
gitprofile push your-username
```

For a second account, repeat steps 1–3 with the other username, then push with `gitprofile push other-username`.

## Nicknames

Give each account a short name and use it instead of the username:
```
gitprofile alias your-username mine
gitprofile alias your-work-username work

gitprofile push mine
gitprofile push work
```
Nicknames work in every command (`push`, `use`, `verify`, `connect`…). See them with `gitprofile alias`, remove one with `gitprofile alias --remove work`, or set one while adding: `gitprofile add your-username --email you@example.com --alias mine`.

## Commands

| Command | What it does |
|---|---|
| `gitprofile add <username>` | Add an account (email, name, SSH key) |
| `gitprofile verify [username]` | Check that GitHub accepts the account's key |
| `gitprofile push [username] [branch]` | Push as that account |
| `gitprofile connect <username> <owner/repo>` | Link this folder to a GitHub repository and account |
| `gitprofile use <username>` | Use this account for commits in this folder |
| `gitprofile alias <username> <nickname>` | Give an account a nickname, then `gitprofile push <nickname>` |
| `gitprofile list` | Show all accounts |
| `gitprofile current` | Show which account is active here |
| `gitprofile default <username>` | Account used when none is given |
| `gitprofile remove <username>` | Remove an account (the key file is kept) |
| `gitprofile help [command]` | Help, and every option |

Inside a connected folder, `gitprofile push` with no username uses the linked account.

## Stop typing your passphrase

If your key has a passphrase, let your computer remember it.

**Windows.** Run this once in PowerShell **as Administrator**:
```
Set-Service ssh-agent -StartupType Automatic; Start-Service ssh-agent
```
Then, in a normal window:
```
ssh-add $env:USERPROFILE\.ssh\gitprofile_your-username_ed25519
```

**macOS**
```
ssh-add --apple-use-keychain ~/.ssh/gitprofile_your-username_ed25519
```

**Linux**
```
eval "$(ssh-agent -s)" && ssh-add ~/.ssh/gitprofile_your-username_ed25519
```

## Troubleshooting

| You see | Do this |
|---|---|
| `No profile or nickname named …` | Check the spelling, see your accounts with `gitprofile list` and nicknames with `gitprofile alias`. |
| `The system cannot find the file specified` | You typed `< >` around the name. Type only the name. |
| `'gitprofile' is not recognized` | Open a new terminal window. If it still fails, run the install command again. |
| `Node.js … is too old` | Install Node.js 22.13 or newer (see *Need Node.js?* above), open a new window, then install again. |
| `The passphrase … was wrong` | Type the passphrase you chose for the key. Test it with `ssh-keygen -y -f <key file>`. |
| `Authentication failed: GitHub did not accept the SSH key` | Add the key to that GitHub account (step 2), then run `gitprofile verify`. |
| `logs in to GitHub as "x", not "y"` | The key was added to the wrong account. Delete it there and add it to the right one. |
| `Stopped: the server did not prove it is GitHub` | Someone on your network may be intercepting the connection, and nothing was sent. Try another network. |
| `Stopped: the commits you are pushing contain … private key or token` | Remove that file from your commits (`git rm --cached <file>`, add it to `.gitignore`, then `git commit --amend`). If it's really safe, use `--allow-secrets`. |
| `A new key needs a passphrase, but there is no terminal` | Run the command in a normal terminal window, or add `--no-passphrase`. |
| `Repository not found` | Check the `owner/repo` name, and create the repository on GitHub first. |
| `does not have write access` | Push with the account that owns the repository, or get added as a collaborator. |
| `There are no commits to push yet` | `git add .` and `git commit -m "First commit"`, then push. |
| `Author identity unknown` | Run `gitprofile use your-username` inside the project, then commit again. |
| `This folder is not inside a Git repository` | `cd` into your project, or run `git init`. |
| `has no remote named "origin"` | `gitprofile connect your-username your-username/repo-name` |
| `Push rejected … commits you do not have` | `git pull --rebase`, then push again. |
| `Could not reach GitHub` | Check your internet connection. Some networks block SSH. |

## Uninstall

**Windows (PowerShell)**
```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.ps1))) -Uninstall
```

**macOS and Linux**
```
npm uninstall -g gitprofile
```

Your SSH keys are never deleted.

## Security

Report vulnerabilities privately; see [SECURITY.md](SECURITY.md).

## License

MIT. Tested automatically on Windows, macOS and Linux with Node.js 22.13 and newer.
