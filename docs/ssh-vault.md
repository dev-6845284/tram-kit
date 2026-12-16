# Reading a vault over SSH (experimental)

TRAM Kit can read a TaskMem vault on another machine over SSH (the **SSH host** vault choice: the
server button in the panel header, or Settings → Plugins → TRAM Kit → Vault). This option is
**experimental**: it depends on the SSH setup of both machines, and it may need extra
troubleshooting before the first export comes through. Reading the vault on this computer is the
supported path.

How it works: the worker runs
`ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 -T -- <host> sh -s` and
sends one POSIX script on stdin that runs `TASKMEM_VAULT='<vault>' '<tm>' export graph` (and
`tm task brief` for Copy brief), reads notes with `realpath` and `head -c`, and polls for changes
every 15 s with `find … -printf`. Everything it runs there is read-only. Empty settings are filled
from tm-route's `~/.taskmem/route.json`. On Windows it uses the built-in
`C:\Windows\System32\OpenSSH\ssh.exe`.

Orca shows only the plugins installed on the computer it runs on, so a second desktop needs its own
TRAM Kit install.

## Checklist

Run each command on the computer where Orca runs, as the same user. Each must work **without any
prompt**; TRAM never answers one.

1. **The key logs in without a prompt.** `BatchMode=yes` turns every password or passphrase prompt
   into a failure. Load the key into ssh-agent (`ssh-add`), then:

   ```sh
   ssh -o BatchMode=yes <host> true && echo ok
   ```

   On Linux, Orca must see the same `SSH_AUTH_SOCK` as your terminal (an Orca started from the
   desktop may not, if the agent is started only in your shell profile).

2. **The host is already in `known_hosts`.** `StrictHostKeyChecking=yes` refuses unknown or changed
   host keys, whatever `~/.ssh/config` says. Connect once by hand (`ssh <host>`) and accept the key.
   After the host was reinstalled, remove the old key with `ssh-keygen -R <host>` and connect again.

3. **The host name is plain.** `user@host`, a host name, an IP address or a `~/.ssh/config` alias:
   no ports and no options. For a port, a jump host or a key file, write a `Host` alias in
   `~/.ssh/config` and use the alias.

4. **The host has a POSIX `sh`, `realpath` and GNU `find`.** Linux has all three. macOS's own `find`
   has no `-printf`, so change polling fails there.

   ```sh
   echo 'command -v sh realpath find; find /tmp -maxdepth 0 -printf ok' | ssh -o BatchMode=yes <host> sh -s
   ```

5. **The `tm` path is right on the host.** A non-interactive SSH login often has a shorter `PATH`
   than your terminal there (`~/.local/bin` or a venv may be missing), so set **TaskMem command (SSH
   host)** to the absolute path (`command -v tm` in a terminal on the host shows it). The file must be
   named `tm` or `taskmem`. Check it the way TRAM runs it:

   ```sh
   echo "TASKMEM_VAULT='/path/to/vault' /path/to/tm export graph </dev/null | head -c 200" | ssh -o BatchMode=yes <host> sh -s
   ```

   The vault folder is the one that holds `TaskMem/` and `Projects/`, as an absolute or `~/` path.

6. **A Windows host needs the WSL route.** Windows' own OpenSSH server starts `cmd` or PowerShell,
   uses `C:\…` paths and `tm.exe`, so a plain Windows SSH host does not work. Run an SSH server
   inside WSL with a WSL copy of `tm`, as TaskMem's
   [docs/wsl-vault.md](https://github.com/dev-6845284/taskmem/blob/main/docs/wsl-vault.md)
   describes, and reach it through a `~/.ssh/config` alias (it listens on its own port).

## Where TRAM says what went wrong

- **The panel.** The setup form lists what is missing (no SSH host, no TaskMem command or vault
  folder on the host), and a failed export shows *The export failed* with ssh's or TaskMem's
  message. The status line in the footer shows later problems, such as *SSH host changed at 10:32
  (see the plugin log)*.
- **The plugin log.** `orca plugin logs local.tram-kit` (on Linux `orca-ide`, never bare `orca`).
  Each first use of an SSH host, `tm` and vault is logged; when a poll fails, the log says once how
  ssh was started (variable names only, never values) and shows the last lines of an `ssh -v` run,
  which usually names the cause (`Permission denied (publickey)`, `Host key verification failed`,
  `Connection timed out`).

If none of this helps, open an issue with the panel's message and the `ssh -v` lines from the log
(remove host names and user names you do not want to share).
