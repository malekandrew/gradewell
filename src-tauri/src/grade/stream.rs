//! Reads Claude's `--output-format stream-json` output: one JSON object per
//! line. We turn tool calls into short progress steps for the UI and pick
//! out the final result.

use serde::Deserialize;
use serde_json::Value;

use super::workspace::Version;

#[derive(Debug, PartialEq)]
pub enum Event {
    /// A short, human description of what Claude is doing now.
    Step(String),
    /// The session started; its id lets a later run pick up where it ended.
    Session(String),
    /// The run ended. `text` is Claude's final reply.
    Result {
        is_error: bool,
        text: String,
        cost_usd: Option<f64>,
    },
}

/// Parses one line of stream-json into the events it carries.
pub fn parse_line(line: &str) -> Vec<Event> {
    let Ok(v) = serde_json::from_str::<Value>(line) else {
        return vec![];
    };
    match v.get("type").and_then(Value::as_str) {
        Some("system") => v
            .get("session_id")
            .and_then(Value::as_str)
            .filter(|_| v.get("subtype").and_then(Value::as_str) == Some("init"))
            .map(|id| vec![Event::Session(id.to_string())])
            .unwrap_or_default(),
        Some("assistant") => v
            .pointer("/message/content")
            .and_then(Value::as_array)
            .map(|blocks| {
                blocks
                    .iter()
                    .filter(|b| b.get("type").and_then(Value::as_str) == Some("tool_use"))
                    .map(|b| {
                        let name = b.get("name").and_then(Value::as_str).unwrap_or("");
                        Event::Step(describe_tool(name, b.get("input").unwrap_or(&Value::Null)))
                    })
                    .collect()
            })
            .unwrap_or_default(),
        Some("result") => vec![Event::Result {
            is_error: v.get("is_error").and_then(Value::as_bool).unwrap_or(false)
                || v.get("subtype").and_then(Value::as_str) != Some("success"),
            text: v
                .get("result")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string(),
            cost_usd: v.get("total_cost_usd").and_then(Value::as_f64),
        }],
        _ => vec![],
    }
}

/// Turns an MCP tool call into a short step such as "Adjusting white balance".
pub fn describe_tool(full_name: &str, input: &Value) -> String {
    let name = full_name.rsplit("__").next().unwrap_or(full_name);
    let label = input
        .get("label")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty());
    match name {
        "list_controls" | "list_commands" => "Reading LightCraft's controls".into(),
        "query_photos" | "select_photos" | "import" => "Opening the photo".into(),
        "render_photo" | "render_preview" => "Looking at the photo".into(),
        "get_develop" => "Saving the settings".into(),
        "set_develop" | "apply_preset" => match label {
            Some(l) => format!("Adjusting: {l}"),
            None => "Adjusting the grade".into(),
        },
        "crop" => "Cropping and straightening".into(),
        "command_run" | "command_batch" => {
            let cmd = input
                .get("command")
                .or_else(|| input.pointer("/commands/0/command"))
                .and_then(Value::as_str)
                .unwrap_or("");
            if cmd.starts_with("mask") {
                "Adding masks".into()
            } else {
                "Running a LightCraft command".into()
            }
        }
        "export" => {
            let file = input
                .get("path")
                .or_else(|| input.get("filename"))
                .or_else(|| input.get("name"))
                .and_then(Value::as_str)
                .and_then(|p| p.rsplit('/').next());
            match file {
                Some(f) => format!("Exporting {f}"),
                None => "Exporting".into(),
            }
        }
        other => other.replace('_', " "),
    }
}

#[derive(Deserialize, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    #[serde(default)]
    pub photo_type: String,
    #[serde(default)]
    pub diagnosis: String,
    #[serde(default)]
    pub versions: Vec<Version>,
    #[serde(default)]
    pub notes: String,
    /// Whether people are in the frame, so Gradewell knows to measure skin.
    #[serde(default)]
    pub people: Option<bool>,
}

/// Finds the JSON summary in Claude's final reply, tolerating a code fence
/// or a sentence around it.
pub fn parse_summary(text: &str) -> Option<Summary> {
    let start = text.find('{')?;
    let end = text.rfind('}')?;
    serde_json::from_str(text.get(start..=end)?).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn tool_calls_become_steps() {
        let line = json!({"type":"assistant","message":{"content":[
            {"type":"text","text":"Let me look."},
            {"type":"tool_use","name":"mcp__lightcraft__render_photo","input":{}},
            {"type":"tool_use","name":"mcp__lightcraft__set_develop","input":{"label":"white balance"}},
            {"type":"tool_use","name":"mcp__lightcraft__command_run","input":{"command":"mask.add"}},
            {"type":"tool_use","name":"mcp__lightcraft__export","input":{"path":"/w/natural.jpg"}}
        ]}})
        .to_string();
        assert_eq!(
            parse_line(&line),
            vec![
                Event::Step("Looking at the photo".into()),
                Event::Step("Adjusting: white balance".into()),
                Event::Step("Adding masks".into()),
                Event::Step("Exporting natural.jpg".into()),
            ]
        );
    }

    #[test]
    fn init_line_gives_the_session() {
        let init = json!({"type":"system","subtype":"init","session_id":"abc"}).to_string();
        assert_eq!(parse_line(&init), vec![Event::Session("abc".into())]);
        let other = json!({"type":"system","subtype":"status","session_id":"abc"}).to_string();
        assert_eq!(parse_line(&other), vec![]);
    }

    #[test]
    fn result_line() {
        let ok = json!({"type":"result","subtype":"success","is_error":false,"result":"{}","total_cost_usd":0.12}).to_string();
        assert_eq!(
            parse_line(&ok),
            vec![Event::Result {
                is_error: false,
                text: "{}".into(),
                cost_usd: Some(0.12)
            }]
        );
        let bad = json!({"type":"result","subtype":"error_max_turns","is_error":false}).to_string();
        assert!(matches!(
            parse_line(&bad)[0],
            Event::Result { is_error: true, .. }
        ));
        assert!(parse_line("not json").is_empty());
        assert!(parse_line(r#"{"type":"system","subtype":"init"}"#).is_empty());
    }

    #[test]
    fn summary_with_fence() {
        let text = "Done.\n```json\n{\"photoType\":\"street\",\"versions\":[{\"name\":\"natural\",\"file\":\"natural.jpg\",\"summary\":\"clean\",\"changes\":[\"Exposure +0.2\"]}],\"notes\":\"ok\"}\n```";
        let s = parse_summary(text).unwrap();
        assert_eq!(s.photo_type, "street");
        assert_eq!(s.versions[0].file, "natural.jpg");
        assert!(parse_summary("no json here").is_none());
    }
}
