//! Finding and running the external tools Gradewell depends on.
//!
//! Apps launched from Finder do not inherit the user's shell `PATH`, so a
//! plain `Command::new("claude")` usually fails on macOS. We look in the
//! usual install locations first and then ask the user's login shell.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

/// Where LightCraft can be installed.
pub fn lightcraft_app_candidates() -> Vec<PathBuf> {
    let mut v = vec![PathBuf::from("/Applications/LightCraft.app")];
    if let Some(home) = dirs::home_dir() {
        v.push(home.join("Applications/LightCraft.app"));
    }
    v
}

pub fn find_lightcraft_app() -> Option<PathBuf> {
    lightcraft_app_candidates().into_iter().find(|p| p.is_dir())
}

pub fn lightcraft_cli(app: &Path) -> PathBuf {
    app.join("Contents/MacOS/lightcraft-cli")
}

/// Finds the `claude` executable.
pub fn find_claude() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(home) = dirs::home_dir() {
        candidates.push(home.join(".claude/local/claude"));
        candidates.push(home.join(".local/bin/claude"));
        candidates.push(home.join(".npm-global/bin/claude"));
        candidates.push(home.join(".bun/bin/claude"));
    }
    candidates.push(PathBuf::from("/opt/homebrew/bin/claude"));
    candidates.push(PathBuf::from("/usr/local/bin/claude"));

    if let Some(found) = candidates.into_iter().find(|p| is_executable(p)) {
        return Some(found);
    }
    for dir in std::env::split_paths(&login_shell_path()) {
        let p = dir.join("claude");
        if is_executable(&p) {
            return Some(p);
        }
    }
    None
}

/// The `PATH` of the user's login shell, cached for the life of the app.
pub fn login_shell_path() -> String {
    static PATH: OnceLock<String> = OnceLock::new();
    PATH.get_or_init(|| {
        let inherited = std::env::var("PATH").unwrap_or_default();
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
        let out = run_with_timeout(
            Command::new(shell).args(["-l", "-c", "printf %s \"$PATH\""]),
            Duration::from_secs(5),
        );
        match out {
            Ok(o) if o.success && !o.stdout.trim().is_empty() => o.stdout.trim().to_string(),
            _ => inherited,
        }
    })
    .clone()
}

fn is_executable(p: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        p.metadata()
            .map(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
            .unwrap_or(false)
    }
    #[cfg(not(unix))]
    {
        p.is_file()
    }
}

pub struct Output {
    pub success: bool,
    pub stdout: String,
}

#[derive(Debug, thiserror::Error)]
pub enum RunError {
    #[error("could not start: {0}")]
    Spawn(#[from] std::io::Error),
    #[error("timed out after {0:?}")]
    Timeout(Duration),
}

/// Runs a command to completion, killing it if it takes longer than `limit`.
pub fn run_with_timeout(cmd: &mut Command, limit: Duration) -> Result<Output, RunError> {
    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let mut stdout = child.stdout.take().expect("piped stdout");
    let out_t = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stdout.read_to_string(&mut s);
        s
    });
    let start = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        if start.elapsed() > limit {
            let _ = child.kill();
            let _ = child.wait();
            return Err(RunError::Timeout(limit));
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    Ok(Output {
        success: status.success(),
        stdout: out_t.join().unwrap_or_default(),
    })
}

/// A `Command` for `program` with the login shell's `PATH`, so tools that
/// `claude` itself spawns (node, MCP servers) are found too.
/// What to tell the user when the Claude CLI's sign-in has expired.
pub const SIGN_IN_AGAIN: &str =
    "Your Claude sign-in has expired. Run `claude auth login` in Terminal, then try again.";

/// Whether a Claude CLI error is about its sign-in (expired, revoked or missing).
pub fn is_auth_error(text: &str) -> bool {
    let t = text.to_lowercase();
    [
        "claude auth login",
        "failed to authenticate",
        "not logged in",
        "please run /login",
        "oauth token has expired",
        "invalid api key",
    ]
    .iter()
    .any(|needle| t.contains(needle))
}

pub fn command(program: &Path) -> Command {
    let mut c = Command::new(program);
    c.env("PATH", login_shell_path());
    c
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spots_expired_sign_in() {
        assert!(is_auth_error("Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again"));
        assert!(!is_auth_error("LightCraft is not running"));
    }
}
