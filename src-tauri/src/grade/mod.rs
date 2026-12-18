//! The grading engine: a queue of photos, graded one at a time by a
//! headless Claude run with LightCraft, each in its own work folder.

pub mod audit;
pub mod keep;
pub mod prompt;
pub mod runner;
pub mod stream;
pub mod workspace;

use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::albums::Album;
use crate::profiles::Profile;
use crate::scan::Photo;
use workspace::{Job, JobStatus, Version};

/// The note on a photo whose grading was cut off by Gradewell closing.
pub const INTERRUPTED: &str = "Grading stopped when Gradewell closed. Grade it again to finish.";

fn interrupted(status: JobStatus, in_queue: bool) -> bool {
    matches!(status, JobStatus::Queued | JobStatus::Running) && !in_queue
}

/// The longest one photo may take before it is stopped.
const PHOTO_LIMIT: Duration = Duration::from_secs(30 * 60);
/// The longest the fix pass after Gradewell's check may take.
const FIX_LIMIT: Duration = Duration::from_secs(15 * 60);
/// The event the UI listens to for progress.
pub const EVENT: &str = "grading";

struct Task {
    album: Album,
    photo: Photo,
    profile: Profile,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    /// The photo this update is about, if any.
    pub album_id: Option<String>,
    pub photo_id: Option<String>,
    pub status: Option<JobStatus>,
    /// What Claude is doing now, such as "Adjusting: white balance".
    pub step: Option<String>,
    pub error: Option<String>,
    /// Photos finished (graded, failed or cancelled) in this batch.
    pub done: usize,
    pub total: usize,
    pub running: bool,
}

#[derive(Default)]
struct State {
    pending: VecDeque<Task>,
    current: Option<(String, String)>,
    step: Option<String>,
    done: usize,
    total: usize,
    worker: bool,
}

#[derive(Default)]
pub struct Queue {
    state: Mutex<State>,
    cancel: Arc<AtomicBool>,
}

impl Queue {
    /// Adds photos to the queue and starts the worker if it is idle.
    /// Photos already queued or grading are skipped.
    pub fn enqueue(&self, app: &AppHandle, album: &Album, photos: Vec<Photo>, profile: &Profile) {
        let mut st = self.state.lock().expect("queue lock");
        if !st.worker {
            st.done = 0;
            st.total = 0;
        }
        for photo in photos {
            let busy = st.current.as_ref() == Some(&(album.id.clone(), photo.id.clone()))
                || st
                    .pending
                    .iter()
                    .any(|t| t.album.id == album.id && t.photo.id == photo.id);
            if busy {
                continue;
            }
            let dir = workspace::photo_dir(&album.path, &photo.id);
            let _ = workspace::write_job(&dir, &new_job(&photo.id, profile, JobStatus::Queued));
            emit(
                app,
                Progress {
                    album_id: Some(album.id.clone()),
                    photo_id: Some(photo.id.clone()),
                    status: Some(JobStatus::Queued),
                    done: st.done,
                    total: st.total + 1,
                    running: true,
                    ..Default::default()
                },
            );
            st.total += 1;
            st.pending.push_back(Task {
                album: album.clone(),
                photo,
                profile: profile.clone(),
            });
        }
        if !st.worker && !st.pending.is_empty() {
            st.worker = true;
            self.cancel.store(false, Ordering::Relaxed);
            let app = app.clone();
            std::thread::spawn(move || worker(app));
        }
    }

    /// Stops the photo being graded and drops the rest of the queue.
    pub fn cancel_all(&self, app: &AppHandle) {
        let mut st = self.state.lock().expect("queue lock");
        for t in st.pending.drain(..) {
            let dir = workspace::photo_dir(&t.album.path, &t.photo.id);
            let mut job = new_job(&t.photo.id, &t.profile, JobStatus::Cancelled);
            job.finished_at = Some(workspace::now());
            let _ = workspace::write_job(&dir, &job);
            emit(
                app,
                Progress {
                    album_id: Some(t.album.id.clone()),
                    photo_id: Some(t.photo.id.clone()),
                    status: Some(JobStatus::Cancelled),
                    running: true,
                    ..Default::default()
                },
            );
        }
        st.total = st.done + usize::from(st.current.is_some());
        self.cancel.store(true, Ordering::Relaxed);
    }

    /// Whether this photo is being graded now or waiting in the queue.
    fn holds(&self, album_id: &str, photo_id: &str) -> bool {
        let st = self.state.lock().expect("queue lock");
        st.current
            .as_ref()
            .is_some_and(|(a, p)| a == album_id && p == photo_id)
            || st
                .pending
                .iter()
                .any(|t| t.album.id == album_id && t.photo.id == photo_id)
    }

    /// Photos whose job.json says queued or grading, but that the queue
    /// doesn't hold, were cut off when Gradewell closed or crashed. They are
    /// marked failed, with a note, so they can simply be graded again.
    pub fn recover_interrupted(&self, album: &Album, photos: &mut [Photo]) {
        for photo in photos {
            let Some(job) = photo.job.as_mut() else {
                continue;
            };
            if interrupted(job.status, self.holds(&album.id, &photo.id)) {
                job.status = JobStatus::Failed;
                job.error = Some(INTERRUPTED.into());
                job.finished_at.get_or_insert_with(workspace::now);
                let _ = workspace::write_job(&workspace::photo_dir(&album.path, &photo.id), job);
            }
        }
    }

    /// The queue's state now, for a window that opens mid-batch.
    pub fn snapshot(&self) -> Progress {
        let st = self.state.lock().expect("queue lock");
        Progress {
            album_id: st.current.as_ref().map(|c| c.0.clone()),
            photo_id: st.current.as_ref().map(|c| c.1.clone()),
            status: st.current.as_ref().map(|_| JobStatus::Running),
            step: st.step.clone(),
            error: None,
            done: st.done,
            total: st.total,
            running: st.worker,
        }
    }
}

fn new_job(photo_id: &str, profile: &Profile, status: JobStatus) -> Job {
    Job {
        photo_id: photo_id.into(),
        status,
        profile: profile.clone(),
        versions: vec![],
        photo_type: String::new(),
        diagnosis: String::new(),
        notes: String::new(),
        graded_from: None,
        error: None,
        queued_at: workspace::now(),
        started_at: None,
        finished_at: None,
        cost_usd: None,
        audit: None,
        kept: vec![],
        work_removed: false,
    }
}

fn emit(app: &AppHandle, p: Progress) {
    let _ = app.emit(EVENT, p);
}

fn worker(app: AppHandle) {
    let queue = app.state::<Queue>();
    loop {
        let task = {
            let mut st = queue.state.lock().expect("queue lock");
            match st.pending.pop_front() {
                Some(t) => {
                    st.current = Some((t.album.id.clone(), t.photo.id.clone()));
                    st.step = None;
                    t
                }
                None => {
                    st.worker = false;
                    st.current = None;
                    let p = Progress {
                        done: st.done,
                        total: st.total,
                        running: false,
                        ..Default::default()
                    };
                    drop(st);
                    emit(&app, p);
                    return;
                }
            }
        };
        queue.cancel.store(false, Ordering::Relaxed);
        let status = grade_one(&app, &queue, &task);
        // Every other photo would fail the same way, so stop the batch.
        let signed_out = status.1.as_deref() == Some(crate::tools::SIGN_IN_AGAIN);
        if signed_out {
            queue.cancel_all(&app);
        }
        let mut st = queue.state.lock().expect("queue lock");
        st.done += 1;
        st.current = None;
        emit(
            &app,
            Progress {
                album_id: Some(task.album.id.clone()),
                photo_id: Some(task.photo.id.clone()),
                status: Some(status.0),
                error: status.1,
                done: st.done,
                total: st.total,
                running: true,
                ..Default::default()
            },
        );
    }
}

/// Grades one photo and records the outcome in its job.json.
fn grade_one(app: &AppHandle, queue: &Queue, task: &Task) -> (JobStatus, Option<String>) {
    let mut job = new_job(&task.photo.id, &task.profile, JobStatus::Running);
    job.started_at = Some(workspace::now());
    job.graded_from = task
        .photo
        .raw
        .as_ref()
        .or(task.photo.image.as_ref())
        .and_then(|p| p.file_name())
        .map(|n| n.to_string_lossy().into_owned());
    let dir = workspace::photo_dir(&task.album.path, &task.photo.id);
    let progress = |step: Option<String>| {
        let st = queue.state.lock().expect("queue lock");
        Progress {
            album_id: Some(task.album.id.clone()),
            photo_id: Some(task.photo.id.clone()),
            status: Some(JobStatus::Running),
            step,
            done: st.done,
            total: st.total,
            running: true,
            ..Default::default()
        }
    };

    let result =
        (|| -> Result<(Vec<Version>, stream::Summary, Option<f64>, audit::Audit), String> {
            let (edit, dir) = workspace::prepare(&task.album.path, &task.photo)
                .map_err(|e| format!("could not prepare the work folder: {e}"))?;
            let _ = workspace::write_job(&dir, &job);
            emit(app, progress(Some("Starting Claude".into())));

            let grading = app.state::<crate::settings::SettingsStore>().get().grading;
            let tools = find_tools(app, &grading)?;
            let skills = skills_dir(app)?;
            let template = std::fs::read_to_string(skills.join("prompts/grade.md"))
                .map_err(|e| format!("the bundled grading prompt is missing: {e}"))?;
            let looks =
                std::fs::read_to_string(skills.join("prompts/looks.md")).unwrap_or_default();
            let looks = prompt::looks_for(&looks, &task.photo.id);
            let prompt = prompt::build(&template, &task.profile, &edit, &dir, &looks);
            let on_step = |step: &str| {
                queue.state.lock().expect("queue lock").step = Some(step.to_string());
                emit(app, progress(Some(step.to_string())));
            };
            let outcome = runner::run(
                &tools,
                &prompt,
                &dir,
                None,
                PHOTO_LIMIT,
                &queue.cancel,
                on_step,
            )
            .map_err(|e| e.to_string())?;

            let mut summary = outcome.summary.unwrap_or_else(|| stream::Summary {
                notes: outcome.final_text,
                ..Default::default()
            });
            let mut versions = collect_versions(&dir, &task.profile, Some(&summary));
            if versions.is_empty() {
                return Err("Claude finished, but no versions were exported".into());
            }
            let mut cost = outcome.cost_usd;

            // Gradewell's own measurement, and one fix pass if it finds anything.
            on_step("Checking the exports against the original");
            let cache = app
                .path()
                .app_cache_dir()
                .map_err(|e| e.to_string())?
                .join("thumbs");
            let people = summary.people == Some(true);
            let first = measure(&task.photo, &dir, &versions, people, &cache);
            let audit = match first {
                None => audit::Audit {
                    note: Some("Gradewell could not read the original to measure against.".into()),
                    ..Default::default()
                },
                Some(first) if !grading.fix_pass || first.iter().all(|(_, _, f)| f.is_empty()) => {
                    to_audit(first, None)
                }
                Some(first) => match (
                    &outcome.session_id,
                    std::fs::read_to_string(skills.join("prompts/fix.md")),
                ) {
                    (Some(session), Ok(fix)) => {
                        on_step("Fixing what the check found");
                        let fix = fix.replace("{{findings}}", &audit::for_claude(&first));
                        match runner::run(
                            &tools,
                            &fix,
                            &dir,
                            Some(session),
                            FIX_LIMIT,
                            &queue.cancel,
                            on_step,
                        ) {
                            Ok(o) => {
                                cost = Some(cost.unwrap_or(0.0) + o.cost_usd.unwrap_or(0.0));
                                if let Some(s) = o.summary {
                                    merge_summary(&mut summary, s);
                                }
                                versions = collect_versions(&dir, &task.profile, Some(&summary));
                                on_step("Checking the fixed exports");
                                match measure(&task.photo, &dir, &versions, people, &cache) {
                                    Some(second) => to_audit(second, Some(&first)),
                                    None => to_audit(first, None),
                                }
                            }
                            Err(runner::RunError::Cancelled) => return Err("cancelled".into()),
                            Err(e) => audit::Audit {
                                note: Some(format!("The fix pass did not finish: {e}")),
                                ..to_audit(first, None)
                            },
                        }
                    }
                    _ => to_audit(first, None),
                },
            };

            let _ = std::fs::write(
                dir.join("notes.md"),
                notes_markdown(
                    &summary,
                    &versions,
                    job.graded_from.as_deref(),
                    Some(&audit),
                ),
            );
            Ok((versions, summary, cost, audit))
        })();

    job.finished_at = Some(workspace::now());
    let status = match result {
        Ok((versions, summary, cost, audit)) => {
            job.status = JobStatus::Done;
            job.audit = Some(audit);
            job.versions = versions;
            job.photo_type = summary.photo_type;
            job.diagnosis = summary.diagnosis;
            job.notes = summary.notes;
            job.cost_usd = cost;
            (JobStatus::Done, None)
        }
        Err(e) if e == "cancelled" => {
            job.status = JobStatus::Cancelled;
            (JobStatus::Cancelled, None)
        }
        Err(e) => {
            let e = if crate::tools::is_auth_error(&e) {
                crate::tools::SIGN_IN_AGAIN.to_string()
            } else {
                e
            };
            job.status = JobStatus::Failed;
            job.error = Some(e.clone());
            (JobStatus::Failed, Some(e))
        }
    };
    let _ = workspace::write_job(&dir, &job);
    status
}

/// The versions that really exist on disk, in profile order, with Claude's
/// descriptions where it gave them.
/// Measures every version against the original. `None` when the original
/// can't be read.
fn measure(
    photo: &Photo,
    dir: &Path,
    versions: &[Version],
    people: bool,
    cache: &Path,
) -> Option<Vec<(String, String, Vec<audit::Finding>)>> {
    // The camera's own JPEG when there is one, else a preview of the RAW.
    let (original, full) = match (&photo.image, &photo.raw) {
        (Some(jpeg), _) => {
            let img = audit::open(jpeg)?;
            let full = image::image_dimensions(jpeg).ok().map(|(w, h)| {
                if (w > h) == (img.width() > img.height()) {
                    (w, h)
                } else {
                    (h, w)
                }
            });
            (img, full)
        }
        (None, Some(raw)) => {
            let preview = crate::thumbs::thumbnail(raw, cache, crate::thumbs::PREVIEW).ok()?;
            (audit::open(&preview)?, None)
        }
        (None, None) => return None,
    };
    let natural_file = versions.iter().find(|v| v.name == "natural");
    let natural = natural_file.and_then(|v| audit::open(&dir.join(&v.file)));
    let aligned = match (full, natural_file) {
        (Some(o), Some(v)) => image::image_dimensions(dir.join(&v.file))
            .map(|e| audit::aligned(o, e))
            .unwrap_or(false),
        _ => false,
    };
    let reference = audit::Reference {
        original: &original,
        original_aligned: aligned,
        natural: natural.as_ref(),
        people,
    };
    Some(
        versions
            .iter()
            .map(|v| {
                let findings = match audit::open(&dir.join(&v.file)) {
                    Some(img) => audit::check(&v.name, &img, &reference),
                    None => vec![],
                };
                (v.name.clone(), v.file.clone(), findings)
            })
            .collect(),
    )
}

fn to_audit(
    found: Vec<(String, String, Vec<audit::Finding>)>,
    before: Option<&[(String, String, Vec<audit::Finding>)]>,
) -> audit::Audit {
    audit::Audit {
        fix_pass: before.is_some(),
        versions: found
            .into_iter()
            .map(|(name, _, findings)| {
                let fixed = before
                    .and_then(|b| b.iter().find(|(n, _, _)| *n == name))
                    .map(|(_, _, f)| audit::resolved(f, &findings))
                    .unwrap_or_default();
                audit::VersionAudit {
                    name,
                    findings,
                    fixed,
                }
            })
            .collect(),
        note: None,
    }
}

/// Folds the fix pass's reply into the first one: versions it describes
/// replace the earlier descriptions, and the rest stay.
fn merge_summary(base: &mut stream::Summary, fix: stream::Summary) {
    for v in fix.versions {
        match base.versions.iter_mut().find(|b| b.name == v.name) {
            Some(b) => *b = v,
            None => base.versions.push(v),
        }
    }
    if !fix.notes.is_empty() {
        base.notes = fix.notes;
    }
}

pub fn collect_versions(
    dir: &Path,
    profile: &Profile,
    summary: Option<&stream::Summary>,
) -> Vec<Version> {
    prompt::wanted_versions(profile)
        .into_iter()
        .filter_map(|name| {
            let described = summary.and_then(|s| s.versions.iter().find(|v| v.name == name));
            let file = described
                .map(|v| v.file.clone())
                .filter(|f| !f.contains('/') && dir.join(f).is_file())
                .unwrap_or_else(|| format!("{name}.jpg"));
            dir.join(&file).is_file().then(|| Version {
                name: name.to_string(),
                file,
                summary: described.map(|v| v.summary.clone()).unwrap_or_default(),
                changes: described.map(|v| v.changes.clone()).unwrap_or_default(),
                review: described.map(|v| v.review.clone()).unwrap_or_default(),
            })
        })
        .collect()
}

/// Claude's read of the photo, each version and its own check, as Markdown.
pub fn notes_markdown(
    summary: &stream::Summary,
    versions: &[Version],
    graded_from: Option<&str>,
    audit: Option<&audit::Audit>,
) -> String {
    let mut out = String::new();
    if !summary.photo_type.is_empty() {
        out += &format!("# {}\n\n", summary.photo_type);
    }
    if let Some(file) = graded_from {
        out += &format!("Graded from {file}\n\n");
    }
    if !summary.diagnosis.is_empty() {
        out += &format!("## What Claude saw\n\n{}\n\n", summary.diagnosis);
    }
    for v in versions {
        out += &format!("## {} ({})\n\n", v.name, v.file);
        if !v.summary.is_empty() {
            out += &format!("{}\n\n", v.summary);
        }
        for c in &v.changes {
            out += &format!("- {c}\n");
        }
        if !v.changes.is_empty() {
            out += "\n";
        }
        if !v.review.is_empty() {
            out += &format!("Check: {}\n\n", v.review);
        }
    }
    if let Some(a) = audit {
        out += "## Gradewell's check\n\n";
        if a.fix_pass {
            out += "Claude made one fix pass after the first check.\n\n";
        }
        for v in &a.versions {
            if v.findings.is_empty() {
                out += &format!("- {}: passed\n", v.name);
            }
            for f in &v.fixed {
                out += &format!("- {}: fixed: {}\n", v.name, f.text);
            }
            for f in &v.findings {
                out += &format!("- {}: {}\n", v.name, f.text);
            }
        }
        if let Some(n) = &a.note {
            out += &format!("- {n}\n");
        }
        out += "\n";
    }
    if !summary.notes.is_empty() {
        out += &format!("## Notes\n\n{}\n", summary.notes);
    }
    out
}

fn skills_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .resolve("skills", tauri::path::BaseDirectory::Resource)
        .map_err(|e| format!("the bundled skills are missing: {e}"))
}

fn find_tools(
    app: &AppHandle,
    grading: &crate::settings::GradingSettings,
) -> Result<runner::Tools, String> {
    let claude =
        crate::tools::find_claude().ok_or("the Claude CLI was not found; run the setup check")?;
    let lightcraft = crate::tools::find_lightcraft_app()
        .ok_or("LightCraft was not found in Applications; run the setup check")?;
    Ok(runner::Tools {
        claude,
        lightcraft_cli: crate::tools::lightcraft_cli(&lightcraft),
        skill_file: skills_dir(app)?.join("photo-color-grading/SKILL.md"),
        env: vec![("PATH".into(), crate::tools::login_shell_path())],
        model: grading.model.cli_name().map(String::from),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::profiles::starter_profiles;

    #[test]
    fn grades_cut_off_by_closing_are_failed() {
        assert!(interrupted(JobStatus::Running, false));
        assert!(interrupted(JobStatus::Queued, false));
        assert!(!interrupted(JobStatus::Running, true));
        assert!(!interrupted(JobStatus::Done, false));
        assert!(!interrupted(JobStatus::Failed, false));
    }

    #[test]
    fn fix_pass_reply_replaces_only_the_versions_it_describes() {
        let mut base = stream::parse_summary(
            r#"{"photoType":"Street","people":true,"versions":[{"name":"natural","file":"natural.jpg","summary":"a","changes":[]},{"name":"vivid","file":"vivid.jpg","summary":"b","changes":[]}],"notes":"first"}"#,
        )
        .unwrap();
        assert_eq!(base.people, Some(true));
        let fix = stream::parse_summary(
            r#"{"versions":[{"name":"vivid","file":"vivid.jpg","summary":"b2","changes":[],"review":"Whites were grey; raised them."}],"notes":""}"#,
        )
        .unwrap();
        merge_summary(&mut base, fix);
        assert_eq!(base.photo_type, "Street");
        assert_eq!(base.notes, "first");
        assert_eq!(base.versions[0].summary, "a");
        assert_eq!(base.versions[1].summary, "b2");
    }

    #[test]
    fn audit_shows_in_the_notes() {
        let finding = |k: &str, t: &str| audit::Finding {
            kind: k.into(),
            text: t.into(),
        };
        let first = vec![(
            "natural".to_string(),
            "natural.jpg".to_string(),
            vec![
                finding("greyWhites", "Whites went grey."),
                finding("darker", "Darker."),
            ],
        )];
        let second = vec![(
            "natural".to_string(),
            "natural.jpg".to_string(),
            vec![finding("darker", "Darker, on purpose.")],
        )];
        let a = to_audit(second, Some(&first));
        assert!(a.fix_pass);
        assert_eq!(a.versions[0].fixed[0].kind, "greyWhites");
        let md = notes_markdown(&stream::Summary::default(), &[], None, Some(&a));
        assert!(md.contains("natural: fixed: Whites went grey."));
        assert!(md.contains("natural: Darker, on purpose."));
    }

    #[test]
    fn notes_keep_the_diagnosis_and_checks() {
        let summary = stream::parse_summary(
            r#"{"photoType":"Street, couple","diagnosis":"Flat light, clashing colours.","versions":[{"name":"adaptive","file":"adaptive.jpg","summary":"Black and white","changes":["B&W mix"],"review":"Faces were grey; lifted orange. 2 passes."}],"notes":"Good moment."}"#,
        )
        .unwrap();
        let md = notes_markdown(&summary, &summary.versions, Some("IMG_1.CR3"), None);
        assert!(md.starts_with("# Street, couple"));
        assert!(md.contains("Graded from IMG_1.CR3"));
        assert!(md.contains("## What Claude saw\n\nFlat light, clashing colours."));
        assert!(md.contains("- B&W mix"));
        assert!(md.contains("Check: Faces were grey; lifted orange. 2 passes."));
        assert!(md.ends_with("## Notes\n\nGood moment.\n"));
    }

    #[test]
    fn only_versions_on_disk_count() {
        let dir = std::env::temp_dir().join(format!("gradewell-collect-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("natural.jpg"), b"x").unwrap();
        std::fs::write(dir.join("adaptive-bw.jpg"), b"x").unwrap();
        let full = starter_profiles().profiles[1].clone();
        let summary = stream::parse_summary(
            r#"{"versions":[{"name":"adaptive","file":"adaptive-bw.jpg","summary":"Black and white"},
                            {"name":"vivid","file":"vivid.jpg"}]}"#,
        );
        let v = collect_versions(&dir, &full, summary.as_ref());
        let names: Vec<_> = v
            .iter()
            .map(|v| (v.name.as_str(), v.file.as_str()))
            .collect();
        assert_eq!(
            names,
            [("natural", "natural.jpg"), ("adaptive", "adaptive-bw.jpg")]
        );
        assert_eq!(v[1].summary, "Black and white");
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
