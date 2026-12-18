//! Gradewell's own check of each exported version against the original.
//! Claude judges the photo by eye; this measures it, so a grey sky, blown
//! highlights, crushed shadows or a shift in skin colour are caught even
//! when the render looked fine. Anything found goes back to Claude for one
//! fix pass, and the result is kept in job.json.

use std::path::Path;

use image::{imageops::FilterType, DynamicImage, RgbImage};
use serde::{Deserialize, Serialize};

/// Long edge, in pixels, that images are measured at.
const MEASURE: u32 = 1024;

/// One thing the check found in a version.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    /// A stable name for the kind of problem, such as `greyWhites`.
    pub kind: String,
    /// What was measured, in words for the photographer and for Claude.
    pub text: String,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct VersionAudit {
    pub name: String,
    /// What is still wrong after the fix pass, if there was one.
    #[serde(default)]
    pub findings: Vec<Finding>,
    /// What the first check found and the fix pass resolved.
    #[serde(default)]
    pub fixed: Vec<Finding>,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Audit {
    pub versions: Vec<VersionAudit>,
    /// Claude was asked to fix what the first check found.
    #[serde(default)]
    pub fix_pass: bool,
    /// Something kept the check or the fix pass from running.
    #[serde(default)]
    pub note: Option<String>,
}

/// Brightness statistics of one image, on 0 to 255 luma.
#[derive(Debug, Clone, PartialEq)]
pub struct Stats {
    pub mean: f64,
    /// Standard deviation of luma: global contrast.
    pub contrast: f64,
    /// The level 99.5% of pixels sit at or below: where the whites peak.
    pub p995: u8,
    /// Percent of the frame blown to white.
    pub clipped: f64,
    /// Percent of the frame crushed to black.
    pub crushed: f64,
}

fn luma(p: &image::Rgb<u8>) -> f64 {
    0.299 * p[0] as f64 + 0.587 * p[1] as f64 + 0.114 * p[2] as f64
}

pub fn stats(img: &RgbImage) -> Stats {
    let n = (img.width() as f64 * img.height() as f64).max(1.0);
    let mut hist = [0u64; 256];
    let (mut sum, mut sq) = (0.0, 0.0);
    for p in img.pixels() {
        let y = luma(p);
        hist[y.round().clamp(0.0, 255.0) as usize] += 1;
        sum += y;
        sq += y * y;
    }
    let mean = sum / n;
    let contrast = (sq / n - mean * mean).max(0.0).sqrt();
    let mut seen = 0u64;
    let mut p995 = 255u8;
    for (level, count) in hist.iter().enumerate() {
        seen += count;
        if seen as f64 >= n * 0.995 {
            p995 = level as u8;
            break;
        }
    }
    let clipped = hist[250..].iter().sum::<u64>() as f64 / n * 100.0;
    let crushed = hist[..=4].iter().sum::<u64>() as f64 / n * 100.0;
    Stats {
        mean,
        contrast,
        p995,
        clipped,
        crushed,
    }
}

/// Shrinks an image to the size it is measured at.
pub fn for_measuring(img: DynamicImage) -> RgbImage {
    if img.width().max(img.height()) > MEASURE {
        img.resize(MEASURE, MEASURE, FilterType::Triangle)
    } else {
        img
    }
    .to_rgb8()
}

/// Skin is found by its colour in YCbCr, a long-standing rule of thumb
/// that holds across skin tones.
fn ycbcr(p: &image::Rgb<u8>) -> (f64, f64, f64) {
    let (r, g, b) = (p[0] as f64, p[1] as f64, p[2] as f64);
    let y = 0.299 * r + 0.587 * g + 0.114 * b;
    let cb = 128.0 - 0.168_736 * r - 0.331_264 * g + 0.5 * b;
    let cr = 128.0 + 0.5 * r - 0.418_688 * g - 0.081_312 * b;
    (y, cb, cr)
}

fn is_skin(p: &image::Rgb<u8>) -> bool {
    let (y, cb, cr) = ycbcr(p);
    y > 40.0 && y < 245.0 && (77.0..=127.0).contains(&cb) && (133.0..=173.0).contains(&cr)
}

/// Average skin colour at the same pixels in two aligned images:
/// (luma, chroma, hue in degrees) for each.
type Skin = (f64, f64, f64);

fn skin_pair(reference: &RgbImage, version: &RgbImage) -> Option<(Skin, Skin)> {
    if reference.dimensions() != version.dimensions() {
        return None;
    }
    let mut acc = [[0.0f64; 4]; 2];
    let mut count = 0u64;
    for (a, b) in reference.pixels().zip(version.pixels()) {
        if !is_skin(a) {
            continue;
        }
        count += 1;
        for (i, p) in [a, b].into_iter().enumerate() {
            let (y, cb, cr) = ycbcr(p);
            let (u, v) = (cb - 128.0, cr - 128.0);
            acc[i][0] += y;
            acc[i][1] += (u * u + v * v).sqrt();
            acc[i][2] += u;
            acc[i][3] += v;
        }
    }
    let total = reference.width() as f64 * reference.height() as f64;
    // Too little skin to judge, such as a few warm bricks.
    if (count as f64) < total * 0.01 {
        return None;
    }
    let n = count as f64;
    let skin = |a: [f64; 4]| (a[0] / n, a[1] / n, (a[3] / n).atan2(a[2] / n).to_degrees());
    Some((skin(acc[0]), skin(acc[1])))
}

fn finding(kind: &str, text: String) -> Finding {
    Finding {
        kind: kind.into(),
        text,
    }
}

fn pct(level: f64) -> u32 {
    (level / 255.0 * 100.0).round() as u32
}

/// What a version is measured against.
pub struct Reference<'a> {
    /// The camera's own file (its JPEG, or a preview of the RAW).
    pub original: &'a RgbImage,
    /// The original lines up pixel for pixel with the exports (no crop).
    pub original_aligned: bool,
    /// The natural version, which every other version is built on.
    pub natural: Option<&'a RgbImage>,
    /// People are in the frame, so skin is measured.
    pub people: bool,
}

/// Measures one version against the reference.
pub fn check(name: &str, version: &RgbImage, r: &Reference) -> Vec<Finding> {
    let o = stats(r.original);
    let v = stats(version);
    let mut out = vec![];

    if v.clipped > o.clipped + 1.0 && v.clipped > o.clipped * 1.5 {
        out.push(finding(
            "clipping",
            format!(
                "More blown highlights than the original: {:.1}% of the frame is pure white, against {:.1}%.",
                v.clipped, o.clipped
            ),
        ));
    }
    let grey_limit = if name == "adaptive" { 215 } else { 230 };
    if o.p995 >= 245 && v.p995 < grey_limit {
        out.push(finding(
            "greyWhites",
            format!(
                "Whites went grey: the brightest areas peak at {}% brightness, against {}% in the original. Bright skies, clouds or white clothing may have been pulled down.",
                pct(v.p995 as f64),
                pct(o.p995 as f64)
            ),
        ));
    }
    // Vivid's punch must keep detail, so it is held closer to the original.
    let (crush_add, crush_mul) = if name == "vivid" {
        (2.0, 1.5)
    } else {
        (3.0, 2.0)
    };
    if v.crushed > o.crushed + crush_add && v.crushed > o.crushed * crush_mul {
        out.push(finding(
            "crushed",
            format!(
                "More crushed shadows than the original: {:.1}% of the frame is pure black, against {:.1}%.",
                v.crushed, o.crushed
            ),
        ));
    }
    if name == "natural" {
        if v.mean < o.mean - 12.0 {
            out.push(finding(
                "darker",
                format!(
                    "Darker than the original: average brightness {}%, against {}%.",
                    pct(v.mean),
                    pct(o.mean)
                ),
            ));
        }
        if v.contrast < o.contrast * 0.85 {
            out.push(finding(
                "flatter",
                format!(
                    "Flatter than the original: {}% less global contrast.",
                    ((1.0 - v.contrast / o.contrast.max(1.0)) * 100.0).round()
                ),
            ));
        }
    }

    if r.people && name != "bw" {
        let (base, label) = match (name, r.natural) {
            ("natural", _) => (r.original_aligned.then_some(r.original), "the original"),
            (_, Some(n)) => (Some(n), "the natural version"),
            (_, None) => (r.original_aligned.then_some(r.original), "the original"),
        };
        if let Some((b, s)) = base.and_then(|b| skin_pair(b, version)) {
            // Vivid keeps natural's skin; a creative look may move it a little.
            let (hue_limit, hot_limit) = if name == "vivid" {
                (6.0, 1.2)
            } else {
                (10.0, 1.4)
            };
            let mut hue = (s.2 - b.2).abs();
            if hue > 180.0 {
                hue = 360.0 - hue;
            }
            if hue > hue_limit {
                out.push(finding(
                    "skinHue",
                    format!("Skin tones shifted in hue by about {hue:.0}° compared with {label}."),
                ));
            }
            if s.1 < b.1 * 0.75 {
                out.push(finding(
                    "skinPale",
                    format!(
                        "Skin looks paler and greyer than in {label}: {:.0}% less colour.",
                        (1.0 - s.1 / b.1) * 100.0
                    ),
                ));
            } else if s.1 > b.1 * hot_limit {
                out.push(finding(
                    "skinHot",
                    format!(
                        "Skin looks more saturated than in {label}: {:.0}% more colour, which can read orange.",
                        (s.1 / b.1 - 1.0) * 100.0
                    ),
                ));
            }
            if s.0 < b.0 - 15.0 {
                out.push(finding(
                    "skinDark",
                    format!(
                        "Skin is darker than in {label}: {}% brightness, against {}%.",
                        pct(s.0),
                        pct(b.0)
                    ),
                ));
            }
        }
    }
    out
}

/// Opens an image for measuring, honouring its orientation.
pub fn open(path: &Path) -> Option<RgbImage> {
    let mut decoder = image::ImageReader::open(path)
        .ok()?
        .with_guessed_format()
        .ok()?
        .into_decoder()
        .ok()?;
    use image::ImageDecoder;
    let orientation = decoder.orientation().ok()?;
    let mut img = DynamicImage::from_decoder(decoder).ok()?;
    img.apply_orientation(orientation);
    Some(for_measuring(img))
}

/// The aspect ratio and size match closely enough that the two line up
/// pixel for pixel once scaled: the version was not cropped.
pub fn aligned(original: (u32, u32), export: (u32, u32)) -> bool {
    let ar = |d: (u32, u32)| d.0 as f64 / d.1.max(1) as f64;
    (ar(original) - ar(export)).abs() / ar(original) < 0.005
        && export.0 as f64 >= original.0 as f64 * 0.95
}

/// The kinds found before that are gone now.
pub fn resolved(before: &[Finding], after: &[Finding]) -> Vec<Finding> {
    before
        .iter()
        .filter(|b| !after.iter().any(|a| a.kind == b.kind))
        .cloned()
        .collect()
}

/// The findings as a list for Claude's fix pass.
pub fn for_claude(audits: &[(String, String, Vec<Finding>)]) -> String {
    audits
        .iter()
        .filter(|(_, _, f)| !f.is_empty())
        .map(|(name, file, f)| {
            let lines: Vec<String> = f.iter().map(|x| format!("  - {}", x.text)).collect();
            format!("- **{name}** (`{file}`):\n{}", lines.join("\n"))
        })
        .collect::<Vec<_>>()
        .join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgb;

    /// A frame with a white sky on top, a mid-grey middle and dark ground.
    fn scene(sky: u8, mid: u8, ground: u8) -> RgbImage {
        RgbImage::from_fn(200, 100, |_, y| match y {
            0..=19 => Rgb([sky, sky, sky]),
            20..=89 => Rgb([mid, mid, mid]),
            _ => Rgb([ground, ground, ground]),
        })
    }

    fn kinds(f: &[Finding]) -> Vec<&str> {
        f.iter().map(|x| x.kind.as_str()).collect()
    }

    fn reference(original: &RgbImage) -> Reference<'_> {
        Reference {
            original,
            original_aligned: true,
            natural: None,
            people: false,
        }
    }

    #[test]
    fn a_faithful_grade_passes() {
        let o = scene(255, 120, 30);
        let v = scene(255, 128, 25);
        assert!(check("natural", &v, &reference(&o)).is_empty());
    }

    #[test]
    fn a_sky_pulled_to_grey_is_caught() {
        let o = scene(255, 120, 30);
        let v = scene(200, 120, 30);
        // Pulling the sky down also flattens the frame.
        assert_eq!(
            kinds(&check("natural", &v, &reference(&o))),
            ["greyWhites", "flatter"]
        );
        assert_eq!(kinds(&check("vivid", &v, &reference(&o))), ["greyWhites"]);
        // A matte adaptive look may soften whites a little more.
        let soft = scene(222, 120, 30);
        assert!(check("adaptive", &soft, &reference(&o)).is_empty());
    }

    #[test]
    fn darker_flatter_clipped_and_crushed() {
        let o = scene(240, 130, 40);
        let dark_flat = scene(200, 100, 60);
        let k = check("natural", &dark_flat, &reference(&o));
        assert!(kinds(&k).contains(&"darker"), "{k:?}");
        assert!(kinds(&k).contains(&"flatter"), "{k:?}");
        // Only natural is held to the original's brightness.
        assert!(!kinds(&check("vivid", &dark_flat, &reference(&o))).contains(&"darker"));

        let blown = scene(255, 130, 0);
        let k = check("vivid", &blown, &reference(&o));
        assert!(kinds(&k).contains(&"clipping"), "{k:?}");
        assert!(kinds(&k).contains(&"crushed"), "{k:?}");
    }

    #[test]
    fn skin_shift_is_measured_against_natural() {
        let skin = Rgb([224, 172, 140]);
        let face = |c: Rgb<u8>| {
            RgbImage::from_fn(100, 100, |x, _| if x < 30 { c } else { Rgb([90, 90, 90]) })
        };
        let original = face(skin);
        let natural = face(skin);
        let teal = face(Rgb([190, 180, 175]));
        let r = Reference {
            original: &original,
            original_aligned: true,
            natural: Some(&natural),
            people: true,
        };
        let k = check("adaptive", &teal, &r);
        assert!(kinds(&k).contains(&"skinPale"), "{k:?}");
        assert!(k[0].text.contains("the natural version"));
        assert!(check("adaptive", &natural, &r).is_empty());
        // A punchy vivid that pushes skin orange is caught, though the same
        // shift passes on a creative look.
        let orange = face(Rgb([232, 165, 122]));
        assert!(kinds(&check("vivid", &orange, &r)).contains(&"skinHot"));
        assert!(!kinds(&check("adaptive", &orange, &r)).contains(&"skinHot"));
        // Black and white has no skin colour to keep.
        assert!(check("bw", &teal, &r).is_empty());
        // Without people, skin isn't measured.
        let none = Reference { people: false, ..r };
        assert!(check("adaptive", &teal, &none).is_empty());
    }

    #[test]
    fn crops_are_not_compared_pixel_for_pixel() {
        assert!(aligned((6000, 4000), (6000, 4000)));
        assert!(aligned((6000, 4000), (5960, 3973)));
        assert!(!aligned((6000, 4000), (4800, 3200)));
        assert!(!aligned((6000, 4000), (4000, 4000)));
    }

    #[test]
    fn resolved_and_listed_for_claude() {
        let a = finding("greyWhites", "Whites went grey.".into());
        let b = finding("darker", "Darker.".into());
        let before = vec![a.clone(), b.clone()];
        let after = vec![finding("darker", "Darker still.".into())];
        assert_eq!(resolved(&before, &after), vec![a]);
        let text = for_claude(&[
            ("natural".into(), "natural.jpg".into(), vec![b]),
            ("vivid".into(), "vivid.jpg".into(), vec![]),
        ]);
        assert_eq!(text, "- **natural** (`natural.jpg`):\n  - Darker.");
    }
}
