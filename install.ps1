<#
.SYNOPSIS
    Installs (or uninstalls) GitProfile on Windows.

.DESCRIPTION
    Checks that Node.js, npm, Git and the OpenSSH client are available, then
    installs the `gitprofile` command globally with npm and verifies it runs.

    One-line install (PowerShell):
      irm https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.ps1 | iex

    One-line install (Command Prompt):
      powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.ps1 | iex"

    With options, from PowerShell:
      & ([scriptblock]::Create((irm https://raw.githubusercontent.com/chsrajavarma8/gitprofile/main/install.ps1))) -Uninstall

    Where GitProfile is installed from (-Source):
      local   : a downloaded or cloned copy of the project (-Path, default: this script's folder)
      npm     : the npm registry
      github  : the GitHub repository (-Repo): the latest published release,
                or the tag or branch given with -Ref
      auto    : local when this script sits in the project folder, otherwise github (default)

    Nothing is installed besides GitProfile itself. Missing prerequisites are
    reported with install instructions; they are never installed silently.
    The script is safe to run with `irm | iex`: it never closes your
    PowerShell window and does not change settings in your session.

.PARAMETER Source
    auto, local, npm or github. See above.

.PARAMETER Repo
    GitHub repository for -Source github, as owner/name.

.PARAMETER Ref
    Tag or branch to install with -Source github, for example v1.1.0.
    Default: the latest published release. Use -Ref main to try unreleased code.

.PARAMETER Version
    npm version or tag to install with -Source npm. Default: latest

.PARAMETER Path
    GitProfile project folder for -Source local. Default: this script's folder.

.PARAMETER Prefix
    Install into this folder instead of npm's global folder (advanced).

.PARAMETER Uninstall
    Remove GitProfile. Your profiles (~\.gitprofile) and SSH keys are kept.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\install.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\install.ps1 -Uninstall
#>
[CmdletBinding()]
param(
    [ValidateSet('auto', 'local', 'npm', 'github')]
    [string]$Source = 'auto',
    [string]$Repo = 'chsrajavarma8/gitprofile',
    [string]$Ref = '',
    [string]$Version = 'latest',
    [string]$Path = '',
    [string]$Prefix = '',
    [switch]$Uninstall
)

# Everything runs inside this script block so that, under `irm | iex`, the
# strict mode, error preference and helper functions do not leak into the
# caller's PowerShell session.
$GitProfileInstallResult = & {
    Set-StrictMode -Version 2.0
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'   # much faster downloads in Windows PowerShell

    # Node.js versions GitProfile supports (matches "engines" in package.json).
    $NodeRequirement = '22.13 or newer'

    function Write-Ok([string]$Message)   { Write-Host "[ OK ] $Message" -ForegroundColor Green }
    function Write-Info([string]$Message) { Write-Host "[ .. ] $Message" -ForegroundColor Cyan }
    function Write-Warn([string]$Message) { Write-Host "[WARN] $Message" -ForegroundColor Yellow }
    function Write-Hint([string]$Message) { Write-Host "       $Message" -ForegroundColor DarkGray }

    # Stop the installer without closing the window: the message is printed and
    # a marker exception unwinds to the catch block at the bottom.
    function Stop-Install([string]$Message, [string]$Hint) {
        Write-Host "[FAIL] $Message" -ForegroundColor Red
        if ($Hint) { Write-Hint $Hint }
        throw 'GITPROFILE_INSTALL_ABORT'
    }

    function Find-Command([string]$Name) {
        $cmd = Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($cmd) { return $cmd.Source }
        return $null
    }

    function Test-NodeVersion([version]$v) {
        if ($v.Major -eq 22) { return $v -ge [version]'22.13.0' }
        if ($v.Major -eq 23) { return $v -ge [version]'23.5.0' }
        return $v.Major -ge 24
    }

    # Reload PATH from the registry so newly installed commands are found.
    function Update-SessionPath {
        $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
        $user = [Environment]::GetEnvironmentVariable('Path', 'User')
        $env:Path = (@($machine, $user) | Where-Object { $_ }) -join ';'
    }

    function Invoke-Npm([string[]]$Arguments) {
        # npm.cmd directly: npm.ps1 may be blocked by the execution policy.
        & $script:NpmCmd @Arguments | Out-Host
        if ($LASTEXITCODE -ne 0) {
            Stop-Install "npm $($Arguments -join ' ') failed (exit code $LASTEXITCODE)." 'See the npm output above.'
        }
    }

    function Get-PrefixArgs {
        if ($Prefix) { return @('--prefix', $Prefix) }
        return @()
    }

    function Get-BinDir {
        if ($Prefix) { return [IO.Path]::GetFullPath($Prefix) }
        $p = (& $script:NpmCmd prefix -g) | Select-Object -First 1
        if ($LASTEXITCODE -ne 0 -or -not $p) { return $null }
        return $p.Trim()
    }

    function Test-ProjectDir([string]$Dir) {
        if (-not $Dir) { return $false }
        $pkgFile = Join-Path $Dir 'package.json'
        if (-not (Test-Path $pkgFile)) { return $false }
        try {
            return ((Get-Content $pkgFile -Raw | ConvertFrom-Json).name -eq 'gitprofile')
        } catch {
            return $false
        }
    }

    try {
        Write-Host '=====================================' -ForegroundColor Cyan
        Write-Host '              GITPROFILE'
        Write-Host '       Windows installer'
        Write-Host '=====================================' -ForegroundColor Cyan
        Write-Host ''

        # ------------------------------------------------------ node / npm
        $NodeExe = Find-Command 'node'
        if (-not $NodeExe) {
            Stop-Install 'Node.js was not found.' "Install Node.js LTS ($NodeRequirement) from https://nodejs.org, or run: winget install OpenJS.NodeJS.LTS  - then open a NEW window and run the install command again."
        }
        $script:NpmCmd = Find-Command 'npm.cmd'
        if (-not $script:NpmCmd) {
            Stop-Install 'npm was not found.' 'npm comes with Node.js. Reinstall Node.js from https://nodejs.org.'
        }

        # ------------------------------------------------------- uninstall
        if ($Uninstall) {
            Write-Info 'Removing GitProfile ...'
            Invoke-Npm (@('uninstall', '-g') + (Get-PrefixArgs) + @('gitprofile'))
            Write-Ok 'GitProfile was uninstalled.'
            Write-Host ''
            Write-Host 'Kept on purpose:'
            Write-Host "  - your profiles:  $(Join-Path $HOME '.gitprofile')   (delete this folder to remove them)"
            Write-Host "  - your SSH keys:  $(Join-Path $HOME '.ssh')"
            Write-Host '  - SSH aliases between "# >>> gitprofile" markers in ~\.ssh\config (remove by hand if you like)'
            return 0
        }

        # --------------------------------------------------- prerequisites
        $nodeVersionText = (& $NodeExe --version) | Select-Object -First 1
        try {
            $nodeVersion = [version]($nodeVersionText.Trim().TrimStart('v'))
        } catch {
            Stop-Install "Could not read the Node.js version ('$nodeVersionText')."
        }
        if (-not (Test-NodeVersion $nodeVersion)) {
            Write-Host "[FAIL] Node.js $nodeVersion is too old. GitProfile needs Node.js $NodeRequirement." -ForegroundColor Red
            Write-Hint 'Update it in one of these ways, then open a NEW window and run the install command again:'
            Write-Hint '  - Download the LTS installer from https://nodejs.org and run it (it replaces the old version)'
            Write-Hint '  - Or run: winget install OpenJS.NodeJS.LTS'
            Write-Hint '  - If you use nvm-windows: nvm install lts  and then  nvm use lts'
            throw 'GITPROFILE_INSTALL_ABORT'
        }
        Write-Ok "Node.js $nodeVersion"
        Write-Ok "npm $((& $script:NpmCmd --version) | Select-Object -First 1)"

        $missing = 0
        $hasGit = [bool](Find-Command 'git')
        if ($hasGit) {
            Write-Ok "$((& git --version) | Select-Object -First 1)"
        } else {
            Write-Warn 'Git was not found. GitProfile needs it to push.'
            Write-Hint 'Install it from https://git-scm.com/download/win or run: winget install Git.Git'
            $missing++
        }
        if ((Find-Command 'ssh') -and (Find-Command 'ssh-keygen')) {
            Write-Ok 'OpenSSH client (ssh, ssh-keygen)'
        } else {
            Write-Warn 'The OpenSSH client was not found. GitProfile needs ssh and ssh-keygen.'
            Write-Hint 'Add it in Settings > System > Optional features > OpenSSH Client,'
            Write-Hint 'or run as administrator: Add-WindowsCapability -Online -Name OpenSSH.Client~~~~0.0.1.0'
            $missing++
        }

        # ---------------------------------------------------------- source
        $ProjectDir = $null
        if ($Path) {
            $full = [IO.Path]::GetFullPath($Path)
            if (-not (Test-ProjectDir $full)) { Stop-Install "$full is not a GitProfile project folder." }
            $ProjectDir = $full
        } elseif (Test-ProjectDir $PSScriptRoot) {
            $ProjectDir = $PSScriptRoot
        }

        $chosen = $Source
        if ($chosen -eq 'auto') {
            if ($ProjectDir) {
                $chosen = 'local'
            } else {
                $chosen = 'github'
            }
        }

        Write-Host ''
        switch ($chosen) {
            'local' {
                if (-not $ProjectDir) {
                    Stop-Install '-Source local needs the GitProfile project folder.' 'Pass it with -Path, or leave -Source out to install from GitHub.'
                }
                Write-Info "Installing GitProfile from $ProjectDir ..."
                # Pack a real copy, so the install keeps working if the folder is moved or deleted.
                $tmp = Join-Path ([IO.Path]::GetTempPath()) ('gitprofile-install-' + [guid]::NewGuid())
                New-Item -ItemType Directory -Path $tmp | Out-Null
                try {
                    Push-Location $ProjectDir
                    try {
                        & $script:NpmCmd pack --pack-destination $tmp --silent | Out-Null
                        if ($LASTEXITCODE -ne 0) { Stop-Install 'npm pack failed.' 'See the npm output above.' }
                    } finally {
                        Pop-Location
                    }
                    $tarball = Get-ChildItem -Path $tmp -Filter 'gitprofile-*.tgz' | Select-Object -First 1
                    if (-not $tarball) { Stop-Install 'npm pack did not create a package.' }
                    Invoke-Npm (@('install', '-g') + (Get-PrefixArgs) + @($tarball.FullName))
                } finally {
                    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
                }
            }
            'npm' {
                Write-Info "Installing gitprofile@$Version from npm ..."
                Invoke-Npm (@('install', '-g') + (Get-PrefixArgs) + @("gitprofile@$Version"))
            }
            'github' {
                if ($Repo -notmatch '^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$') {
                    Stop-Install "Invalid -Repo '$Repo'." 'Pass the repository as owner/name, for example: -Repo octocat/gitprofile'
                }
                [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
                $refName = $Ref
                if (-not $refName) {
                    # Install the latest published release, never unreleased code on main.
                    $api = "https://api.github.com/repos/$Repo/releases/latest"
                    Write-Info 'Finding the latest release ...'
                    try {
                        $release = Invoke-RestMethod -Uri $api -UseBasicParsing -Headers @{ 'User-Agent' = 'gitprofile-installer' }
                        $refName = [string]$release.tag_name
                    } catch {
                        Stop-Install "Could not find the latest GitProfile release ($api)." "Check your internet connection. If no release has been published yet, pick a tag yourself (-Ref v1.1.0) or opt in to the latest code (-Ref main). ($($_.Exception.Message))"
                    }
                    if (-not $refName) { Stop-Install "Could not read the latest release tag from $api." 'Pick a version yourself, for example: -Ref v1.1.0' }
                }
                if ($refName -notmatch '^[A-Za-z0-9._/-]+$') { Stop-Install "Invalid -Ref '$refName'." }
                # Download GitHub's archive of the repository and install that file.
                # (Newer npm versions refuse "github:owner/repo" installs, and this
                # way Git is not needed for installing.)
                $url = "https://codeload.github.com/$Repo/tar.gz/$refName"
                Write-Info "Downloading GitProfile from github.com/$Repo ($refName) ..."
                $tmp = Join-Path ([IO.Path]::GetTempPath()) ('gitprofile-install-' + [guid]::NewGuid())
                New-Item -ItemType Directory -Path $tmp | Out-Null
                try {
                    $tgz = Join-Path $tmp 'gitprofile.tgz'
                    try {
                        Invoke-WebRequest -Uri $url -OutFile $tgz -UseBasicParsing
                    } catch {
                        Stop-Install "Could not download $url" "Check your internet connection, and that the repository and tag or branch exist. ($($_.Exception.Message))"
                    }
                    Write-Info 'Installing ...'
                    Invoke-Npm (@('install', '-g') + (Get-PrefixArgs) + @($tgz))
                } finally {
                    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
                }
            }
        }

        # ---------------------------------------------------------- verify
        Update-SessionPath
        $binDir = Get-BinDir
        $exe = $null
        if ($binDir -and (Test-Path (Join-Path $binDir 'gitprofile.cmd'))) {
            $exe = Join-Path $binDir 'gitprofile.cmd'
        } else {
            $exe = Find-Command 'gitprofile.cmd'
        }
        if (-not $exe) {
            Stop-Install 'GitProfile was installed but the gitprofile command could not be found.' "Look in npm's global folder: $binDir"
        }
        $installed = (& $exe version) | Select-Object -First 1
        if ($LASTEXITCODE -ne 0) { Stop-Install "gitprofile did not run correctly: $installed" }
        Write-Ok "Installed $installed"

        $onPath = $false
        if ($binDir) {
            $want = $binDir.TrimEnd('\')
            $onPath = @($env:Path -split ';' | Where-Object { $_ -and ($_.TrimEnd('\') -ieq $want) }).Count -gt 0
        }
        if (-not $onPath) {
            Write-Warn "$binDir is not on your PATH, so 'gitprofile' may not be found in new windows."
            Write-Hint "Add it with: [Environment]::SetEnvironmentVariable('Path', [Environment]::GetEnvironmentVariable('Path','User') + ';$binDir', 'User')"
        }
        if ($missing -gt 0) {
            Write-Warn 'Install the missing tools listed above before using GitProfile.'
        }

        Write-Host ''
        Write-Host 'Next steps (open a new window first):' -ForegroundColor Cyan
        Write-Host '  gitprofile add YOUR-GITHUB-USERNAME --email you@example.com'
        Write-Host '  gitprofile verify YOUR-GITHUB-USERNAME'
        Write-Host '  gitprofile push YOUR-GITHUB-USERNAME'
        Write-Host ''
        Write-Host 'Help: gitprofile help   Troubleshooting: https://github.com/chsrajavarma8/gitprofile#troubleshooting'
        return 0
    } catch {
        if ("$_" -ne 'GITPROFILE_INSTALL_ABORT') {
            Write-Host "[FAIL] Unexpected error: $_" -ForegroundColor Red
            Write-Hint 'Please report it at https://github.com/chsrajavarma8/gitprofile/issues'
        }
        return 1
    }
}

# Run as a file (-File install.ps1): report the result as the exit code.
# Run through `irm | iex`: just return, so the window stays open.
if ($MyInvocation.MyCommand.Path) { exit $GitProfileInstallResult }
Remove-Variable -Name GitProfileInstallResult, Source, Repo, Ref, Version, Path, Prefix, Uninstall -ErrorAction SilentlyContinue
