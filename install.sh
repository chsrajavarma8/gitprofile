#!/bin/sh
# Installs GitProfile on macOS and Linux.
#
#   curl -fsSL https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.sh | sh
#
# Checks for Node.js 22.13+, npm, Git and OpenSSH, downloads GitProfile from
# GitHub and installs the `gitprofile` command with npm. Nothing else is
# installed or changed.
#
# By default the latest published release is installed, never unreleased code.
# Pin a version with:            GITPROFILE_REF=v1.1.0 sh install.sh
# Try the latest code on main:   GITPROFILE_REF=main sh install.sh
set -eu

REPO="chsrajavarma8/gitprofile"
REF="${GITPROFILE_REF:-}"

ok()   { printf '\033[32m[ OK ]\033[0m %s\n' "$1"; }
warn() { printf '\033[33m[WARN]\033[0m %s\n' "$1"; }
fail() { printf '\033[31m[FAIL]\033[0m %s\n' "$1" >&2; [ -n "${2:-}" ] && printf '       %s\n' "$2" >&2; exit 1; }
has()  { command -v "$1" >/dev/null 2>&1; }

if [ -n "$REF" ]; then
  case "$REF" in
    *[!A-Za-z0-9._/-]*) fail "Invalid GITPROFILE_REF: $REF" ;;
  esac
fi

has node || fail "Node.js was not found." "Install Node.js 22.13 or newer from https://nodejs.org (or: brew install node / nvm install 22), then run this again."
has npm  || fail "npm was not found." "npm comes with Node.js. Reinstall Node.js from https://nodejs.org."

node -e '
  const [a, b] = process.versions.node.split(".").map(Number);
  process.exit(a > 23 || (a === 23 && b >= 5) || (a === 22 && b >= 13) ? 0 : 1);
' || fail "Node.js $(node --version) is too old. GitProfile needs 22.13 or newer." "Update from https://nodejs.org (or: nvm install 22), open a new terminal, then run this again."
ok "Node.js $(node --version)"

if has git; then ok "$(git --version)"; else warn "Git was not found. Install it before using GitProfile."; fi
if has ssh && has ssh-keygen; then ok "OpenSSH client"; else warn "ssh/ssh-keygen not found. Install the OpenSSH client before using GitProfile."; fi

if has curl; then fetch() { curl -fsSL --proto '=https' --tlsv1.2 "$1" -o "$2"; }
elif has wget; then fetch() { wget -q --https-only "$1" -O "$2"; }
else fail "Neither curl nor wget was found."; fi

tmp="$(mktemp -d 2>/dev/null || mktemp -d -t gitprofile)"
trap 'rm -rf "$tmp"' EXIT INT TERM

if [ -z "$REF" ]; then
  printf '[ .. ] Finding the latest release ...\n'
  api="https://api.github.com/repos/$REPO/releases/latest"
  fetch "$api" "$tmp/release.json" || fail "Could not find the latest GitProfile release ($api)." \
    "Check your internet connection. If no release has been published yet, pick a tag yourself (GITPROFILE_REF=v1.1.0 sh install.sh) or opt in to the latest code (GITPROFILE_REF=main sh install.sh)."
  REF="$(node -e '
    try {
      const tag = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).tag_name;
      if (typeof tag === "string" && /^[A-Za-z0-9._\/-]+$/.test(tag)) process.stdout.write(tag);
    } catch {}
  ' "$tmp/release.json")"
  [ -n "$REF" ] || fail "Could not read the latest release tag from $api." \
    "Pick a version yourself: GITPROFILE_REF=v1.1.0 sh install.sh"
fi

url="https://codeload.github.com/$REPO/tar.gz/$REF"
printf '[ .. ] Downloading GitProfile (%s) ...\n' "$REF"
fetch "$url" "$tmp/gitprofile.tgz" || fail "Could not download $url" "Check your internet connection."

printf '[ .. ] Installing ...\n'
if ! npm install -g "$tmp/gitprofile.tgz"; then
  fail "npm install failed." "If it was a permission error, set up a user npm folder: https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally"
fi

if has gitprofile; then
  ok "Installed $(gitprofile version)"
else
  warn "Installed, but 'gitprofile' is not on your PATH yet. Open a new terminal, or add $(npm prefix -g)/bin to PATH."
fi
printf '\nNext steps:\n  gitprofile add YOUR-GITHUB-USERNAME --email you@example.com\n  gitprofile verify YOUR-GITHUB-USERNAME\n  gitprofile push YOUR-GITHUB-USERNAME\n\nHelp: https://github.com/chsrajavarma8/gitprofile#readme\n'
