# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Report them privately through GitHub: open
https://github.com/chsrajavarma8/gitprofile/security/advisories/new
and describe the problem, how to reproduce it, and what an attacker could do.
You will get a reply within 7 days. Once a fix is released you will be credited
in the changelog unless you prefer not to be.

## Supported versions

Only the latest release receives security fixes. Update by running the install
command again (see https://gitprofile.rajavarma.site).

## What GitProfile protects

- GitHub's SSH host keys are built in and checked strictly on every connection.
- Before each push, GitProfile checks which GitHub account the key logs in as.
- New commits are scanned for private keys, access tokens and `.env` files.
- `git`, `ssh` and `ssh-keygen` are run from absolute paths on `PATH`, never from
  the current folder, so a repository cannot plant its own `git.exe`.
- Remote host names that could be read as command-line options are rejected.
- `~/.gitprofile/config.json` and `~/.ssh/config` are written atomically, readable
  only by you, and `~/.ssh/config` is backed up before every change.
- GitProfile never stores passwords or tokens and never uploads, overwrites or
  deletes key files.