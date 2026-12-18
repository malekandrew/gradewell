//! Builds the task Claude gets for one photo. The wording lives in the
//! bundled skills (`skills/prompts/grade.md`), so it updates with the app;
//! this module only fills in the photo, the work folder and the profile.

use std::path::Path;

use crate::profiles::Profile;

/// The versions a profile asks for, in the order they are made.
pub fn wanted_versions(profile: &Profile) -> Vec<&'static str> {
    let v = &profile.versions;
    [
        (v.natural, "natural"),
        (v.vivid, "vivid"),
        (v.adaptive, "adaptive"),
        (v.bw, "bw"),
    ]
    .into_iter()
    .filter_map(|(on, name)| on.then_some(name))
    .collect()
}

/// Fills `template` for one photo.
pub fn build(template: &str, profile: &Profile, photo: &Path, workdir: &Path) -> String {
    let versions = wanted_versions(profile)
        .iter()
        .map(|v| format!("- **{v}** → `{v}.jpg`"))
        .collect::<Vec<_>>()
        .join("\n");
    let crop = if profile.crop {
        "allowed. Crop and straighten where the photo clearly benefits, keeping the original aspect ratio unless another is clearly better."
    } else {
        "not allowed. Keep the full frame exactly as shot; do not call `crop`, and leave geometry and upright corrections off."
    };
    let masks = if profile.ai_masks {
        "use AI sky and subject masks where they help. If the AI masking model is not installed or a mask comes out rough, don't fake it with radial masks around the subject: use the safer local tools below or leave that change out, and say so in the notes."
    } else {
        "use only LightCraft's built-in masks (linear gradients, luminance and colour ranges, and radial masks only as described below). Do not use AI subject or sky masks."
    };
    let (grain_natural, grain_look) = if profile.grain {
        (
            "Finish it with a subtle, very fine grain that adds texture without changing the look.",
            "Finish it with a light, fine grain tuned to the look.",
        )
    } else {
        (
            "It stays clean, with no grain.",
            "Finish it with a light, fine grain tuned to the look.",
        )
    };
    template
        .replace("{{photo}}", &photo.display().to_string())
        .replace("{{workdir}}", &workdir.display().to_string())
        .replace("{{versions}}", &versions)
        .replace("{{crop}}", crop)
        .replace("{{masks}}", masks)
        .replace("{{grain_natural}}", grain_natural)
        .replace("{{grain_look}}", grain_look)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::profiles::starter_profiles;

    const TEMPLATE: &str = include_str!("../../../skills/prompts/grade.md");

    #[test]
    fn fills_every_placeholder() {
        let full = starter_profiles().profiles[1].clone();
        let out = build(
            TEMPLATE,
            &full,
            Path::new("/p/.gradewell/IMG_1/source/IMG_1.CR3"),
            Path::new("/p/.gradewell/IMG_1"),
        );
        assert!(!out.contains("{{"), "unfilled placeholder in:\n{out}");
        assert!(out.contains("`/p/.gradewell/IMG_1/source/IMG_1.CR3`"));
        assert!(out.contains("**natural** → `natural.jpg`"));
        assert!(out.contains("**vivid** → `vivid.jpg`"));
        assert!(out.contains("**adaptive** → `adaptive.jpg`"));
        assert!(out.contains("Crop and straighten: allowed"));
        assert!(out.contains("It stays clean, with no grain."));
    }

    #[test]
    fn grain_on_every_version() {
        let mut p = starter_profiles().profiles[1].clone();
        p.grain = true;
        let out = build(TEMPLATE, &p, Path::new("/x.CR3"), Path::new("/w"));
        assert!(!out.contains("no grain"));
        assert!(out.contains("subtle, very fine grain"));
    }

    #[test]
    fn colour_only_profile() {
        let colour = starter_profiles().profiles[0].clone();
        assert_eq!(wanted_versions(&colour), ["natural"]);
        let out = build(TEMPLATE, &colour, Path::new("/x.jpg"), Path::new("/w"));
        assert!(!out.contains("vivid.jpg"));
        assert!(out.contains("Crop and straighten: not allowed"));
        assert!(out.contains("Do not use AI subject or sky masks"));
    }
}
