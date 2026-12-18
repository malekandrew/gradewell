//! The setup pre-check shown on first launch: is the Claude CLI installed
//! and signed in with a subscription, is LightCraft installed, does its MCP
//! server answer, and is the optional SAM 3 masking model present.

use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::Stdio;
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};
use tauri::Manager;

use crate::tools;

#[derive(Serialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    Ready,
    Warning,
    Missing,
    /// Not required; the app works without it.
    Optional,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Check {
    pub id: &'static str,
    pub title: &'static str,
    pub status: Status,
    pub detail: String,
    /// A short hint on how to fix it, shown when the check is not ready.
    pub fix: Option<String>,
    pub required: bool,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SetupReport {
    pub checks: Vec<Check>,
    /// True when every required check is ready.
    pub ready: bool,
}

pub fn run(_app: &tauri::AppHandle) -> SetupReport {
    let claude = check_claude();
    let (lightcraft, cli) = check_lightcraft();
    let mcp = match &cli {
        Some(cli) => check_mcp(cli),
        None => Check {
            id: "mcp",
            title: "LightCraft MCP server",
            status: Status::Missing,
            detail: "Needs LightCraft first.".into(),
            fix: None,
            required: true,
        },
    };
    let sam = check_sam();
    let checks = vec![claude, lightcraft, mcp, sam];
    let ready = checks
        .iter()
        .filter(|c| c.required)
        .all(|c| c.status == Status::Ready || c.status == Status::Warning);
    SetupReport { checks, ready }
}

fn check_claude() -> Check {
    let base = |status, detail: String, fix: Option<&str>| Check {
        id: "claude",
        title: "Claude CLI",
        status,
        detail,
        fix: fix.map(str::to_string),
        required: true,
    };
    let Some(bin) = tools::find_claude() else {
        return base(
            Status::Missing,
            "Not found on this Mac.".into(),
            Some("Install Claude Code from claude.com/claude-code, then run the check again."),
        );
    };
    let version = tools::run_with_timeout(
        tools::command(&bin).arg("--version"),
        Duration::from_secs(15),
    )
    .ok()
    .filter(|o| o.success)
    .map(|o| o.stdout.trim().to_string())
    .unwrap_or_else(|| "unknown version".into());

    let status = tools::run_with_timeout(
        tools::command(&bin).args(["auth", "status"]),
        Duration::from_secs(15),
    );
    match status {
        Ok(out) => {
            let auth = parse_auth_status(&out.stdout, out.success);
            match auth {
                Auth::Subscription => match ping(&bin) {
                    Ping::Ok => base(
                        Status::Ready,
                        format!("Signed in with your Claude subscription · {version}"),
                        None,
                    ),
                    Ping::Expired => base(
                        Status::Missing,
                        format!("Your Claude sign-in has expired · {version}"),
                        Some("Run `claude auth login` in Terminal, then run the check again."),
                    ),
                    Ping::Failed(e) => base(
                        Status::Warning,
                        format!("Signed in, but a test request failed: {e} · {version}"),
                        Some("Run `claude -p hello` in Terminal to see what is wrong."),
                    ),
                },
                Auth::ApiKey => base(
                    Status::Warning,
                    format!(
                        "Signed in with an API key, so grading is billed to the API · {version}"
                    ),
                    Some("To use your subscription instead, run `claude auth login` in Terminal."),
                ),
                Auth::Other(method) => base(
                    Status::Ready,
                    format!("Signed in ({method}) · {version}"),
                    None,
                ),
                Auth::SignedOut => base(
                    Status::Missing,
                    format!("Installed but not signed in · {version}"),
                    Some(
                        "Run `claude auth login` in Terminal and sign in with your Claude account.",
                    ),
                ),
            }
        }
        Err(e) => base(
            Status::Warning,
            format!("Installed ({version}), but the sign-in check failed: {e}"),
            Some("Run `claude auth status` in Terminal to see what is wrong."),
        ),
    }
}

enum Ping {
    Ok,
    Expired,
    Failed(String),
}

/// `claude auth status` still says "logged in" after a subscription login
/// has expired, so send one tiny request to be sure it really works.
fn ping(bin: &Path) -> Ping {
    let out = tools::run_with_timeout(
        tools::command(bin).args([
            "-p",
            "Reply with the single word OK.",
            "--model",
            "haiku",
            "--tools",
            "",
            "--strict-mcp-config",
            "--output-format",
            "json",
        ]),
        Duration::from_secs(60),
    );
    match out {
        Ok(o) => ping_result(&o.stdout, o.success),
        Err(e) => Ping::Failed(e.to_string()),
    }
}

fn ping_result(stdout: &str, success: bool) -> Ping {
    let v: Option<Value> = serde_json::from_str(stdout.trim()).ok();
    let is_error = v
        .as_ref()
        .and_then(|v| v.get("is_error"))
        .and_then(Value::as_bool)
        .unwrap_or(!success);
    let text = v
        .as_ref()
        .and_then(|v| v.get("result"))
        .and_then(Value::as_str)
        .unwrap_or(stdout)
        .trim()
        .to_string();
    if !is_error && success {
        Ping::Ok
    } else if tools::is_auth_error(&text) {
        Ping::Expired
    } else {
        let first = text.lines().next().unwrap_or("no answer").to_string();
        Ping::Failed(first)
    }
}

#[derive(Debug, PartialEq, Eq)]
enum Auth {
    Subscription,
    ApiKey,
    Other(String),
    SignedOut,
}

/// Reads the JSON that `claude auth status` prints. Exit code 0 means
/// signed in; `authMethod` says how.
fn parse_auth_status(stdout: &str, exit_ok: bool) -> Auth {
    let method = serde_json::from_str::<Value>(stdout.trim())
        .ok()
        .and_then(|v| {
            v.get("authMethod")
                .and_then(Value::as_str)
                .map(str::to_string)
        });
    match (exit_ok, method.as_deref()) {
        (false, _) | (_, Some("none")) => Auth::SignedOut,
        (true, Some("claude.ai")) | (true, Some("oauth_token")) => Auth::Subscription,
        (true, Some("api_key")) | (true, Some("api_key_helper")) => Auth::ApiKey,
        (true, Some(other)) => Auth::Other(other.to_string()),
        (true, None) => Auth::Other("unknown method".into()),
    }
}

fn check_lightcraft() -> (Check, Option<std::path::PathBuf>) {
    let Some(app) = tools::find_lightcraft_app() else {
        return (
            Check {
                id: "lightcraft",
                title: "LightCraft",
                status: Status::Missing,
                detail: "LightCraft.app was not found in Applications.".into(),
                fix: Some("Install LightCraft and move it to the Applications folder.".into()),
                required: true,
            },
            None,
        );
    };
    let cli = tools::lightcraft_cli(&app);
    let version = app_version(&app);
    let where_ = app
        .parent()
        .map(|p| p.display().to_string())
        .unwrap_or_default();
    if !cli.exists() {
        return (
            Check {
                id: "lightcraft",
                title: "LightCraft",
                status: Status::Warning,
                detail: format!("Installed in {where_}, but its command-line tool is missing."),
                fix: Some("Update LightCraft to a version that ships lightcraft-cli.".into()),
                required: true,
            },
            None,
        );
    }
    let detail = match version {
        Some(v) => format!("Installed in {where_} · version {v}"),
        None => format!("Installed in {where_}"),
    };
    (
        Check {
            id: "lightcraft",
            title: "LightCraft",
            status: Status::Ready,
            detail,
            fix: None,
            required: true,
        },
        Some(cli),
    )
}

fn app_version(app: &Path) -> Option<String> {
    let plist = app.join("Contents/Info.plist");
    let out = tools::run_with_timeout(
        std::process::Command::new("/usr/bin/plutil").args([
            "-extract",
            "CFBundleShortVersionString",
            "raw",
            &plist.to_string_lossy(),
        ]),
        Duration::from_secs(5),
    )
    .ok()?;
    out.success.then(|| out.stdout.trim().to_string())
}

fn check_mcp(cli: &Path) -> Check {
    let base = |status, detail: String, fix: Option<&str>| Check {
        id: "mcp",
        title: "LightCraft MCP server",
        status,
        detail,
        fix: fix.map(str::to_string),
        required: true,
    };
    // LightCraft imports the folder it is started on and exits if it holds no
    // photos, so give it a tiny grey JPEG to open.
    let scratch = std::env::temp_dir().join("gradewell-mcp-check");
    let _ = std::fs::create_dir_all(&scratch);
    let sample = scratch.join("gradewell-check.jpg");
    if !sample.is_file() {
        let _ = image::RgbImage::from_pixel(16, 16, image::Rgb([128, 128, 128])).save(&sample);
    }
    match probe_mcp(cli, &scratch, MCP_LIMIT) {
        Ok(n) => base(
            Status::Ready,
            format!("Connected, {n} tools available"),
            None,
        ),
        Err(e) => base(
            Status::Missing,
            format!("LightCraft's MCP server did not answer: {e}"),
            Some("Open LightCraft once, then run the check again. If it still fails, update LightCraft."),
        ),
    }
}

/// LightCraft may load its models on first start, so give it time.
const MCP_LIMIT: Duration = Duration::from_secs(60);

/// Starts `lightcraft-cli mcp <folder>`, performs the MCP handshake over
/// stdio and returns how many tools the server offers. On failure the error
/// says whether the server stopped or stayed silent, with its last stderr line.
pub fn probe_mcp(cli: &Path, folder: &Path, limit: Duration) -> Result<usize, String> {
    let mut child = tools::command(cli)
        .arg("mcp")
        .arg(folder)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("could not start it ({e})"))?;

    let stderr_tail = Arc::new(Mutex::new(String::new()));
    if let Some(stderr) = child.stderr.take() {
        let tail = Arc::clone(&stderr_tail);
        std::thread::spawn(move || {
            for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                if !line.trim().is_empty() {
                    *tail.lock().expect("stderr lock") = line.trim().to_string();
                }
            }
        });
    }

    let mut stdin = child.stdin.take().ok_or("no stdin")?;
    let stdout = child.stdout.take().ok_or("no stdout")?;
    let (tx, rx) = mpsc::channel::<Value>();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Ok(v) = serde_json::from_str::<Value>(&line) {
                if tx.send(v).is_err() {
                    break;
                }
            }
        }
    });

    let send = |stdin: &mut std::process::ChildStdin, v: Value| -> Result<(), String> {
        writeln!(stdin, "{v}").map_err(|e| e.to_string())?;
        stdin.flush().map_err(|e| e.to_string())
    };
    let wait_for = |id: i64| -> Result<Value, String> {
        let deadline = std::time::Instant::now() + limit;
        loop {
            let left = deadline.saturating_duration_since(std::time::Instant::now());
            let msg = rx.recv_timeout(left).map_err(|e| match e {
                mpsc::RecvTimeoutError::Timeout => {
                    format!("no answer within {} seconds", limit.as_secs())
                }
                mpsc::RecvTimeoutError::Disconnected => "it stopped".to_string(),
            })?;
            if msg.get("id").and_then(Value::as_i64) == Some(id) {
                if let Some(err) = msg.get("error") {
                    return Err(err.to_string());
                }
                return Ok(msg.get("result").cloned().unwrap_or(Value::Null));
            }
        }
    };

    let result = (|| {
        send(
            &mut stdin,
            json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{
                "protocolVersion":"2025-06-18",
                "capabilities":{},
                "clientInfo":{"name":"gradewell-setup-check","version":env!("CARGO_PKG_VERSION")}
            }}),
        )?;
        wait_for(1)?;
        send(
            &mut stdin,
            json!({"jsonrpc":"2.0","method":"notifications/initialized"}),
        )?;
        send(
            &mut stdin,
            json!({"jsonrpc":"2.0","id":2,"method":"tools/list"}),
        )?;
        let tools = wait_for(2)?;
        Ok(tools
            .get("tools")
            .and_then(Value::as_array)
            .map(Vec::len)
            .unwrap_or(0))
    })();

    let stopped = matches!(child.try_wait(), Ok(Some(_)));
    let _ = child.kill();
    let exit = child.wait().ok();
    result.map_err(|e: String| {
        // Give the stderr reader a moment to catch the last line.
        std::thread::sleep(Duration::from_millis(100));
        let mut msg = e;
        if stopped || msg == "it stopped" {
            if let Some(code) = exit.and_then(|s| s.code()) {
                msg = format!("it stopped (exit code {code})");
            }
        }
        let tail = stderr_tail.lock().expect("stderr lock").clone();
        if !tail.is_empty() {
            msg = format!("{msg}: {tail}");
        }
        msg
    })
}

fn check_sam() -> Check {
    // LightCraft does not yet expose whether its SAM 3 model is installed,
    // so this check is informational until it does.
    Check {
        id: "sam3",
        title: "AI masking model (SAM 3)",
        status: Status::Optional,
        detail: "Optional. Without it, sky and subject masks use LightCraft's built-in masks."
            .into(),
        fix: None,
        required: false,
    }
}

/// The version of the grading skills bundled with this build.
pub fn bundled_skills_version(app: &tauri::AppHandle) -> Option<String> {
    let dir = app
        .path()
        .resolve("skills", tauri::path::BaseDirectory::Resource)
        .ok()?;
    let manifest = std::fs::read_to_string(dir.join("manifest.json")).ok()?;
    let v: Value = serde_json::from_str(&manifest).ok()?;
    v.get("version").and_then(Value::as_str).map(str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(unix)]
    fn fake_server(name: &str, script: &str) -> std::path::PathBuf {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("gradewell-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("lightcraft-cli");
        std::fs::write(&path, format!("#!/bin/sh\n{script}\n")).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        path
    }

    #[cfg(unix)]
    #[test]
    fn probe_counts_tools() {
        let cli = fake_server(
            "mcp-ok",
            r#"read l; echo '{"jsonrpc":"2.0","id":1,"result":{}}'; read l; read l; echo '{"jsonrpc":"2.0","id":2,"result":{"tools":[{},{},{}]}}'; sleep 1"#,
        );
        assert_eq!(
            probe_mcp(&cli, &std::env::temp_dir(), Duration::from_secs(5)),
            Ok(3)
        );
    }

    #[cfg(unix)]
    #[test]
    fn probe_reports_a_crash_with_its_error() {
        let cli = fake_server("mcp-crash", "echo 'error: catalog is locked' >&2; exit 3");
        let err = probe_mcp(&cli, &std::env::temp_dir(), Duration::from_secs(5)).unwrap_err();
        assert_eq!(err, "it stopped (exit code 3): error: catalog is locked");
    }

    #[cfg(unix)]
    #[test]
    fn probe_reports_silence() {
        let cli = fake_server("mcp-silent", "sleep 5");
        let err = probe_mcp(&cli, &std::env::temp_dir(), Duration::from_secs(1)).unwrap_err();
        assert_eq!(err, "no answer within 1 seconds");
    }

    #[test]
    fn ping_sees_an_expired_login() {
        let out = r#"{"type":"result","is_error":true,"result":"Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again"}"#;
        assert!(matches!(ping_result(out, false), Ping::Expired));
        let ok = r#"{"type":"result","is_error":false,"result":"OK"}"#;
        assert!(matches!(ping_result(ok, true), Ping::Ok));
        assert!(matches!(ping_result("", false), Ping::Failed(_)));
    }

    #[test]
    fn subscription_login_is_ready() {
        let out = r#"{"loggedIn":true,"authMethod":"claude.ai"}"#;
        assert_eq!(parse_auth_status(out, true), Auth::Subscription);
    }

    #[test]
    fn api_key_is_flagged() {
        let out = r#"{"loggedIn":true,"authMethod":"api_key"}"#;
        assert_eq!(parse_auth_status(out, true), Auth::ApiKey);
    }

    #[test]
    fn non_zero_exit_means_signed_out() {
        assert_eq!(parse_auth_status("{}", false), Auth::SignedOut);
        assert_eq!(
            parse_auth_status(r#"{"authMethod":"none"}"#, true),
            Auth::SignedOut
        );
    }

    #[test]
    fn unknown_method_still_counts_as_signed_in() {
        assert_eq!(
            parse_auth_status(r#"{"authMethod":"third_party"}"#, true),
            Auth::Other("third_party".into())
        );
        assert_eq!(
            parse_auth_status("not json", true),
            Auth::Other("unknown method".into())
        );
    }
}
