//! Runs one headless Claude CLI session for one photo, on the user's own
//! Claude sign-in, with LightCraft's MCP server as its only tools.

use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use serde_json::json;

use super::stream::{self, Event, Summary};

/// Everything a run needs to know about the tools on this Mac.
pub struct Tools {
    pub claude: PathBuf,
    pub lightcraft_cli: PathBuf,
    /// The bundled grading skill, appended to Claude's system prompt.
    pub skill_file: PathBuf,
    /// Extra environment, such as the login shell's PATH.
    pub env: Vec<(String, String)>,
    /// The model to ask for; `None` leaves it to the CLI.
    pub model: Option<String>,
}

pub struct Outcome {
    /// The Claude session, for a follow-up run with `--resume`.
    pub session_id: Option<String>,
    pub summary: Option<Summary>,
    pub final_text: String,
    pub cost_usd: Option<f64>,
}

#[derive(Debug, thiserror::Error)]
pub enum RunError {
    #[error("could not start Claude: {0}")]
    Spawn(std::io::Error),
    #[error("cancelled")]
    Cancelled,
    #[error("took longer than {0} minutes and was stopped")]
    Timeout(u64),
    #[error("Claude stopped with an error: {0}")]
    Claude(String),
    #[error("could not write the run log: {0}")]
    Io(#[from] std::io::Error),
}

/// The arguments for `claude`. Built-in tools are switched off (`--tools ""`),
/// so Claude can only use LightCraft, and only LightCraft is allowed to run
/// without a prompt. With `resume`, the run continues that session, so
/// Claude still has the photo, its diagnosis and every saved setting.
pub fn claude_args(
    tools: &Tools,
    prompt: &str,
    workdir: &Path,
    resume: Option<&str>,
) -> Vec<String> {
    // LightCraft imports the photos in the folder it is started on and exits
    // if there are none, so point it at the photo's copies, not the work folder.
    let library = workdir.join(crate::grade::workspace::SOURCE);
    let mcp = json!({
        "mcpServers": {
            "lightcraft": {
                "type": "stdio",
                "command": tools.lightcraft_cli,
                "args": ["mcp", library],
            }
        }
    });
    let mut args: Vec<String> = vec![
        "-p".into(),
        prompt.into(),
        "--output-format".into(),
        "stream-json".into(),
        "--verbose".into(),
        "--strict-mcp-config".into(),
        "--mcp-config".into(),
        mcp.to_string(),
        "--append-system-prompt-file".into(),
        tools.skill_file.display().to_string(),
        "--tools".into(),
        String::new(),
        "--allowedTools".into(),
        "mcp__lightcraft".into(),
        "--permission-mode".into(),
        "dontAsk".into(),
    ];
    if let Some(model) = &tools.model {
        args.push("--model".into());
        args.push(model.clone());
    }
    if let Some(id) = resume {
        args.push("--resume".into());
        args.push(id.into());
    }
    args
}

/// Runs Claude in `workdir`, calling `on_step` with each progress step.
/// Appends the raw stream to `log.jsonl` in the work folder (a follow-up
/// run adds to the same log).
#[allow(clippy::too_many_arguments)]
pub fn run(
    tools: &Tools,
    prompt: &str,
    workdir: &Path,
    resume: Option<&str>,
    limit: Duration,
    cancel: &AtomicBool,
    mut on_step: impl FnMut(&str),
) -> Result<Outcome, RunError> {
    let mut cmd = Command::new(&tools.claude);
    cmd.args(claude_args(tools, prompt, workdir, resume))
        .current_dir(workdir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for (k, v) in &tools.env {
        cmd.env(k, v);
    }
    let mut child = cmd.spawn().map_err(RunError::Spawn)?;

    let stdout = child.stdout.take().expect("piped stdout");
    let mut stderr = child.stderr.take().expect("piped stderr");
    let (tx, rx) = mpsc::channel::<String>();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if tx.send(line).is_err() {
                break;
            }
        }
    });
    let err_t = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stderr.read_to_string(&mut s);
        s
    });

    let log_file = std::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(resume.is_some())
        .truncate(resume.is_none())
        .open(workdir.join("log.jsonl"))?;
    let mut log = std::io::BufWriter::new(log_file);
    let mut session_id = None;
    let start = Instant::now();
    let mut result: Option<(bool, String, Option<f64>)> = None;
    let stop = |child: &mut std::process::Child| {
        let _ = child.kill();
        let _ = child.wait();
    };

    loop {
        if cancel.load(Ordering::Relaxed) {
            stop(&mut child);
            return Err(RunError::Cancelled);
        }
        if start.elapsed() > limit {
            stop(&mut child);
            return Err(RunError::Timeout(limit.as_secs() / 60));
        }
        match rx.recv_timeout(Duration::from_millis(200)) {
            Ok(line) => {
                writeln!(log, "{line}")?;
                for ev in stream::parse_line(&line) {
                    match ev {
                        Event::Step(s) => on_step(&s),
                        Event::Session(id) => session_id = Some(id),
                        Event::Result {
                            is_error,
                            text,
                            cost_usd,
                        } => result = Some((is_error, text, cost_usd)),
                    }
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }
    log.flush()?;
    let status = child.wait()?;
    let stderr = err_t.join().unwrap_or_default();

    match result {
        Some((false, text, cost_usd)) => Ok(Outcome {
            session_id,
            summary: stream::parse_summary(&text),
            final_text: text,
            cost_usd,
        }),
        Some((true, text, _)) => Err(RunError::Claude(first_line(&text, &stderr))),
        None => Err(RunError::Claude(if status.success() {
            "it ended without a result".into()
        } else {
            first_line("", &stderr)
        })),
    }
}

fn first_line(text: &str, stderr: &str) -> String {
    [text, stderr]
        .iter()
        .flat_map(|s| s.lines())
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("no details")
        .chars()
        .take(300)
        .collect()
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn tempdir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("gradewell-run-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// A stand-in `claude` that records its arguments, "exports" a version
    /// and prints a stream like the real CLI.
    fn fake_claude(dir: &Path, body: &str) -> PathBuf {
        let p = dir.join("claude");
        std::fs::write(
            &p,
            format!("#!/bin/sh\nprintf '%s\\n' \"$@\" > args.txt\n{body}\n"),
        )
        .unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        p
    }

    fn tools(claude: PathBuf) -> Tools {
        Tools {
            claude,
            lightcraft_cli: "/Applications/LightCraft.app/Contents/MacOS/lightcraft-cli".into(),
            skill_file: "/skills/photo-color-grading/SKILL.md".into(),
            env: vec![],
            model: None,
        }
    }

    #[test]
    fn successful_run() {
        let bin = tempdir("ok-bin");
        let work = tempdir("ok-work");
        let summary = r#"{\"photoType\":\"street\",\"versions\":[{\"name\":\"natural\",\"file\":\"natural.jpg\",\"summary\":\"clean\",\"changes\":[]}],\"notes\":\"fine\"}"#;
        let claude = fake_claude(
            &bin,
            &format!(
                r#"echo '{{"type":"system","subtype":"init","session_id":"s-1"}}'
echo '{{"type":"assistant","message":{{"content":[{{"type":"tool_use","name":"mcp__lightcraft__render_photo","input":{{}}}}]}}}}'
touch natural.jpg
echo '{{"type":"assistant","message":{{"content":[{{"type":"tool_use","name":"mcp__lightcraft__export","input":{{"path":"natural.jpg"}}}}]}}}}'
echo '{{"type":"result","subtype":"success","is_error":false,"result":"{summary}","total_cost_usd":0.5}}'"#
            ),
        );
        let mut steps = vec![];
        let out = run(
            &tools(claude),
            "grade it",
            &work,
            None,
            Duration::from_secs(20),
            &AtomicBool::new(false),
            |s| steps.push(s.to_string()),
        )
        .unwrap();
        assert_eq!(steps, ["Looking at the photo", "Exporting natural.jpg"]);
        let s = out.summary.unwrap();
        assert_eq!(s.versions[0].file, "natural.jpg");
        assert_eq!(out.cost_usd, Some(0.5));
        assert_eq!(out.session_id.as_deref(), Some("s-1"));
        assert!(work.join("natural.jpg").is_file());
        assert!(work.join("log.jsonl").is_file());

        let args = std::fs::read_to_string(work.join("args.txt")).unwrap();
        for a in [
            "--strict-mcp-config",
            "--permission-mode",
            "dontAsk",
            "mcp__lightcraft",
            "stream-json",
        ] {
            assert!(args.lines().any(|l| l == a), "missing {a} in {args}");
        }
        assert!(args.contains("\"args\":[\"mcp\","));
        assert!(!args.lines().any(|l| l == "--resume"));
        assert!(!args.lines().any(|l| l == "--model"));
        assert!(
            args.contains("/source\"]"),
            "LightCraft must open the source copies: {args}"
        );
        std::fs::remove_dir_all(&bin).unwrap();
        std::fs::remove_dir_all(&work).unwrap();
    }

    #[test]
    fn model_and_resume_arguments() {
        let mut t = tools("/bin/claude".into());
        t.model = Some("opus".into());
        let args = claude_args(&t, "fix it", Path::new("/w"), Some("s-1"));
        let at = |a: &str| args.iter().position(|x| x == a).unwrap();
        assert_eq!(args[at("--model") + 1], "opus");
        assert_eq!(args[at("--resume") + 1], "s-1");
    }

    #[test]
    fn error_result_and_crash() {
        let bin = tempdir("err-bin");
        let work = tempdir("err-work");
        let claude = fake_claude(
            &bin,
            r#"echo '{"type":"result","subtype":"error_during_execution","is_error":true,"result":"LightCraft is not running"}'"#,
        );
        let e = run(
            &tools(claude),
            "x",
            &work,
            None,
            Duration::from_secs(20),
            &AtomicBool::new(false),
            |_| {},
        )
        .err()
        .unwrap();
        assert_eq!(
            e.to_string(),
            "Claude stopped with an error: LightCraft is not running"
        );

        let crash = fake_claude(&bin, "echo 'Not logged in' >&2\nexit 1");
        let e = run(
            &tools(crash),
            "x",
            &work,
            None,
            Duration::from_secs(20),
            &AtomicBool::new(false),
            |_| {},
        )
        .err()
        .unwrap();
        assert_eq!(e.to_string(), "Claude stopped with an error: Not logged in");
        std::fs::remove_dir_all(&bin).unwrap();
        std::fs::remove_dir_all(&work).unwrap();
    }

    #[test]
    fn cancel_and_timeout_stop_the_process() {
        let bin = tempdir("slow-bin");
        let work = tempdir("slow-work");
        let slow = fake_claude(&bin, "sleep 30");
        let cancelled = AtomicBool::new(true);
        let e = run(
            &tools(slow.clone()),
            "x",
            &work,
            None,
            Duration::from_secs(20),
            &cancelled,
            |_| {},
        )
        .err()
        .unwrap();
        assert!(matches!(e, RunError::Cancelled));
        let t = Instant::now();
        let e = run(
            &tools(slow),
            "x",
            &work,
            None,
            Duration::from_millis(300),
            &AtomicBool::new(false),
            |_| {},
        )
        .err()
        .unwrap();
        assert!(matches!(e, RunError::Timeout(_)));
        assert!(t.elapsed() < Duration::from_secs(5));
        std::fs::remove_dir_all(&bin).unwrap();
        std::fs::remove_dir_all(&work).unwrap();
    }
}
