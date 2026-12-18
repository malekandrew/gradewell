---
name: "photo-color-grading"
description: "Use when asked to edit, grade or make a photo look better in LightCraft (or another Lightroom-style editing MCP): read the photo, route by photo type, balance it, then deliver a natural version and an adaptive version chosen for that photo."
---

# Photo color grading: natural + adaptive, routed by photo type

The goal is the edit a professional delivers after a shoot, not a flat "corrected" file: the photo looks intentional, the subject pops, the light feels good, and the color supports the mood. Every photo gets TWO results:

- **Natural (the main deliverable):** fully finished and ready to use anywhere (balanced light, true color, subject clear), with no obvious stylized look. This is the version the user is most likely to keep, so it gets the most care.
- **Adaptive:** a distinct creative treatment chosen for THIS photo from what is actually in it: it may be black and white, dramatic low-key, an obvious color-filter look, film, high-key airy, or something else. It is never a default look, never random, and never just "the natural one, warmer and darker". Claude chooses the treatment through the reasoning in Step 5; the user does not pick it, unless they ask for a specific one.

Every slider you move needs a reason tied to what you see in this photo. Work through the steps in order.

## Step 0: Learn the tools (LightCraft MCP)

LightCraft's MCP is driven by develop settings and commands. At the start of a session:

1. `list_controls` to get every develop slider id, range, default and current value. Use these real ids; don't guess names (known examples: `light.exposure`, `wb.temp`, `wb.tint`). Note which exist for highlights, shadows, whites, blacks, contrast, texture, clarity, dehaze, vibrance, saturation, HSL / color mixer bands, black and white mix, color grading wheels, tone curve, vignette, grain, sharpening, noise reduction, lens corrections, geometry / upright.
2. `list_commands` with filters like `mask`, `copy`, `duplicate`, `virtual`, `snapshot`, `preset`, `reset` to see what this build supports.
3. Pick the photo with `query_photos` / `select_photos` (or `import` for a new file).

Useful tools:
- `get_develop` returns the full settings JSON. Save it before and after each version.
- `set_develop` with `values` (slider id to value) or `settings` (partial JSON), plus a `label`, so each step is its own undo step.
- `crop` for crop rect `[x0,y0,x1,y1]` and straighten angle.
- `render_photo` / `render_preview` to SEE the result. Use them after every major step.
- `command_run` / `command_batch` for masks (for example `mask.add`) and anything without a helper. Mask commands act on the active photo: `select_photos` first.
- `apply_preset` (with `amount`) if a preset is a useful starting point.
- `export` for final files (default 3000 px long edge; `longEdge: 0` for full size; jpg quality around 92 for sharing).

Note: `wb.temp` / `wb.tint` are Kelvin for raws, and relative for other files (6500 means as shot).

If a control or command doesn't exist, skip that step and say so in the report. Don't fake it with something else. If another editing MCP is used instead, map these steps to its tools the same way.

## Step 1: Understand the photo

Render a preview (`render_photo`, about 1600 px) and write a short diagnosis, 5 to 8 lines:

- **Type:** portrait (single), couple or group, landscape or cityscape, close-up / macro / detail, food, product, street or travel or event, night, architecture or interior, pet or wildlife.
- **Main subject:** what the viewer should see first and where it sits in the frame.
- **Light:** direction, hardness, time of day, mixed sources (daylight plus tungsten, LED, fluorescent).
- **Exposure state:** under, over, or fine; clipped highlights (sky, skin, windows) or crushed shadows. Note the darkest area that matters (a black coat, dark hair) and whether it already has texture.
- **White balance state:** neutral, too warm, too cool, green or magenta cast. Check whites, grays and skin.
- **Color content:** dominant hues and whether they help or distract (a red sign pulling the eye, green spill on skin).
- **Existing mood:** what the scene already feels like.
- **Problems:** haze, noise, flat contrast, a distracting bright edge, a crooked horizon.

## Step 2: Choose the route by type

Each route sets priorities for both versions and lists adaptive treatments that often suit it. They are candidates for Step 5's reasoning, not defaults.

**Portrait / couple / group**
- Priority: faces. Healthy, even skin; eyes bright; subject brighter and clearer than the background.
- People come first: skin must stay as rich as the original or slightly richer and warmer, never paler. No look, palette or background fix may drain color from faces.
- Protect skin: low or negative clarity and texture on faces; watch orange and red saturation. Skin is made of red, orange and some yellow, so global cuts to those sliders (to calm a red coat, a yellow sign or foliage) also wash out faces. Keep red and yellow saturation near 0 globally (no lower than about -10) and orange at 0 or slightly positive.
- Masks: subject or face lift (+0.1 to +0.3 exposure, saturation +5 to +10 if skin looks flat), darken or desaturate the background slightly. Make sure every face sits well inside the subject mask's solid center, not in its feathered edge: a face in the falloff also gets the background's desaturation. Desaturate distracting colors in the background through the background mask, not with the global color mixer.
- Protect dark clothing and hair: black coats and dark hair should still show fabric and strands, not flat black (see Step 3, point 6).
- Adaptive candidates: black and white, soft airy, warm golden, moody low-key, film.

**Landscape / cityscape**
- Priority: depth and sky. Recover highlights, deepen blues, separate foreground and background.
- More texture, clarity and a little dehaze are fine. Shape greens (often less saturated, shifted toward yellow or teal).
- Masks: darken and enrich the sky; lift the foreground; graduated edges. Skip sky masks and dehaze where the sky is fully clipped behind detailed structures (bridges, trees): they leave jagged halos. Check edges at full size.
- Adaptive candidates: punchy vivid, golden glow, moody storm, cool blue hour, black and white, cinematic.

**Close-up / macro / detail**
- Priority: the textured subject against a quiet background.
- Texture up on the subject; background darker and simpler; a stronger vignette works.
- Adaptive candidates: dramatic dark background, rich saturated color, soft pastel, black and white.

**Food**
- Priority: appetizing, true color. Warm but not orange; whites (plates) clean; texture up.
- Avoid cool or green casts and heavy split toning; greens should look fresh.
- Adaptive candidates: warm rich, bright airy, dark moody (food on dark tables). Never black and white or a strong color filter.

**Product**
- Priority: the product's real color and clean whites. The adaptive version changes the mood around the product, never the product's color.
- Adaptive candidates: high-contrast commercial, clean bright, dark premium.

**Street / travel / event**
- Priority: the moment and the people in it; balance mixed light.
- Adaptive candidates: black and white, gritty contrast with grain, warm film, cinematic.

**Night**
- Priority: control light sources, keep blacks deep, clean noise, fix mixed color temperatures.
- Adaptive candidates: cinematic neon (teal shadows, warm lights), moody cool, rich warm, black and white.

**Architecture / interior**
- Priority: straight verticals and horizons, even light, clean whites. Try the automatic perspective correction first (`geometry.upright`, for example "vertical"), then crop away the empty edges it leaves.
- Adaptive candidates: crisp high contrast, black and white, warm cozy interior.

**Pet / wildlife**
- Priority: the eyes and fur detail; natural fur color.
- Adaptive candidates: dark dramatic background, warm glow, punchy natural.

Rule for every route: both versions must flatter the subject first. Never push a look that ruins skin, food color or a product's real color. With people in the frame, compare each face with the original before exporting: if skin looks paler, grayer or cooler than in the camera file (in a color version), fix that before anything else, even if it means softening the look.

## Step 3: Balance the photo (shared base)

This base is the same for both versions. Use the adjustment reference at the end for ranges.

1. **Crop and straighten** with `crop`: level horizons and verticals, remove edge distractions, put the subject on a strong point. Keep the original aspect ratio unless the photo clearly needs another.
2. **Lens corrections** if available.
3. **White balance:** neutralize first. Skin should read healthy (not orange, not pink, not gray), whites white.
4. **Exposure, highlights, shadows, whites, blacks:** subject well exposed, shadows still have depth. First render 100% crops of the brightest and darkest areas and see which hold detail. Recover highlights only where detail is there to come back (a sky with pale blue or cloud shape, a bright wall with texture), and only as far as it returns. A flat pure-white sky, window or lamp holds nothing to recover: leave it a clean, bright white, since pulling it down only turns it grey. Where a bright area mixes the two, recover the part with detail locally (a soft gradient or sky mask) and keep global whites up. Lift shadows the same way, only where texture is waiting. Work from the RAW when there is one: it holds far more highlight and shadow range than the JPEG.
5. **Reset the end points:** after pulling highlights or lifting shadows, push whites up and blacks down again until the brightest real whites (a scarf, a shirt, a white sneaker) read white, not gray, and the deepest shadows read near black. Recovery without this step makes the photo darker and flatter than the original.
6. **Don't crush important shadows:** a black coat, dark hair or a dark jacket should still read as black but show texture (fabric, seams, strands). If it is near pure black in the camera file or after step 5, add a luminance-range mask on the darkest tones (`mask.add` with `kind: luminanceRange`, `lo: 0`, `hi` about 0.15) with shadows +30 to +40, blacks +20 to +25 and a little exposure. Leave global blacks at 0 to -8 on photos with dark clothing; pull them lower only for an intentional low-key look.
7. **Noise reduction** if the photo needs it, especially where shadows were lifted.

Render and check, then save the result with `get_develop` as the base.

## Step 4: Natural version

Starting from the base:
- Gentle contrast or a light S-curve.
- Vibrance +10 to +25; saturation near 0.
- Small HSL fixes only: correct skin, calm distracting colors, slightly deepen the sky.
- Light texture or clarity by route (none on faces).
- Subtle masks by route (subject lift, background calm).
- Mild sharpening; vignette 0 to -10 at most.
- No split toning, no grain, no stylized curve.

Render and check (Step 6), then export it. Save its settings with `get_develop`.

## Step 5: Adaptive version

### Choose the treatment by reasoning, not habit

Before touching a slider, write 2 to 4 lines of reasoning that name specific things in THIS photo and the treatment they point to. Use these cues:

- **Black and white:** the light, shapes, texture or expressions carry the photo, and the color adds nothing or distracts (mixed lighting, clashing clothes, a busy colorful crowd, grey overcast light, strong graphic architecture, a candid emotional moment). Build it with the B&W mix: brighten skin (orange, red), set each important area apart in tone, then add contrast and local light.
- **Dramatic / low-key:** there is directional or hard light, a darker background, or the subject can be isolated by light; the mood is intimate, serious or cinematic. Keep the subject lit and the edges falling into shadow.
- **Obvious color-filter look** (warm golden, cool blue, teal and orange, green or magenta film tint, monochrome tint): the scene already has a dominant color or a complementary pair worth amplifying (sunset light, blue hour, neon, warm interior lights against blue windows). The tint must come from a color that is really in the scene.
- **Film / vintage:** the subject is everyday, nostalgic or candid, and soft light plus a faded or grainy finish would add warmth and character.
- **High-key / airy:** the scene is bright and soft (snow, white interiors, overcast beach, light clothing) and the mood is gentle.
- **Punchy vivid:** strong color and clean light (clear sky, saturated surroundings) where boosting depth and color is the strongest version of the scene.
- **Silhouette or graphic:** the subject is backlit against a bright, interesting background and its outline tells the story.

Then check the choice:
- Does it serve the subject and the moment, and keep people flattering? A strong color look on people still follows the skin rules; black and white is exempt from skin color but must keep faces bright and clear.
- Is it clearly different from the natural version, not the natural one slightly warmer or darker?
- Within a set of different photos, don't fall back on the same look each time: each photo earns its own treatment. Within a set of near-identical captures, use one treatment for all of them.

State the chosen treatment and the reasoning in one or two sentences tied to the photo (for example "the overcast light is flat and the crowd's colors clash, but the couple's expressions and the marble steps have strong tones, so black and white").

### Make it

- If `list_commands` shows a virtual copy or duplicate command, make a copy and edit the copy, so both versions stay in the library.
- Otherwise apply the adaptive settings on the same photo after the natural one is exported, and label the step with `set_develop` so it can be undone. Tell the user the photo now holds the adaptive version and that the natural settings are saved.

Starting from the natural settings, build the treatment with the tools it needs: B&W mix and treatment for black and white; tone curve, blacks and masks for low-key; color grading wheels, white balance and HSL for color looks; matte curve and grain for film. A LightCraft preset with `apply_preset` (and `amount`) is fine as a starting point, but adjust it to the photo afterwards.

Keep the route's rules: people flattering, product and food colors true, and important shadows still holding some texture unless the treatment is deliberately low-key or a silhouette.

## Step 6: Check both versions

Render each one and judge it fresh:
1. Does the eye go to the subject first?
2. Does skin look healthy (in color versions)? Is food appetizing? Is the product its real color?
3. Are whites believably white and blacks deep enough?
4. Any clipped highlights, halos around edges, banding in the sky or neon colors?
5. Crushed shadows: look at the darkest area that matters (a black coat, dark hair) at a closer crop. Does it still show texture? Compare it with the original: it should not be darker or flatter than the camera file unless the treatment is meant to be low-key.
6. Is the natural version clean and ready to use, and is the adaptive version clearly different and justified by the reasoning?
7. Does each look like a better version of the moment, not a filter?
8. Compare each version with the original side by side: is it darker or flatter than the original without that being the intent? Do whites still reach near white and blacks near black? If not, raise whites, lower blacks or lift exposure before exporting. A natural version should never look duller than the camera's own file.

The most common mistakes are too much clarity, too much saturation, too much dehaze, orange skin, crushed dark clothing, and an over-lifted shadow that flattens the image. When in doubt, reduce the strongest moves by about a quarter. Refine in one or two passes, then stop.

## Step 7: Export and report

Export both with `export`, named `<original>-natural` and `<original>-adaptive`, in the same folder unless the user says otherwise.

Tell the user briefly:
- Photo type and main subject, in one line.
- The adaptive treatment and the reasoning that led to it.
- The 3 to 5 changes that mattered most in each version.
- Where the two files are, and anything the tools couldn't do (for example no mask command in this build).

## Sets of photos

For a shoot or a series of near-identical captures: run the full workflow on one hero image, then apply the same natural and adaptive settings to the rest and fix exposure, white balance, crop and mask positions per photo, so each set of versions looks consistent.

## Adjustment reference

Slider ranges assume Lightroom-style scales (most are -100 to +100). Adjust to the ranges `list_controls` reports. These are starting ranges, not presets: decide from what you see.

### Tone (light)
- **Exposure:** subject well exposed, usually midtones around the middle of the histogram. Low-key looks can sit lower, airy looks higher.
- **Highlights:** pull down (-20 to -80) only where a bright area still holds detail that comes back (a sky with gradation, skin shine, a textured wall). Areas that are flat pure white stay white; pulling highlights on them, or on a photo that doesn't need it, greys out whites.
- **Shadows:** lift (+10 to +50) to open detail; keep some true shadow so the image doesn't go flat.
- **Whites:** set the bright point; push until just before clipping for punch. After a strong highlights pull, whites usually need +10 to +30 to bring back sparkle. Don't leave whites negative unless something important still clips.
- **Blacks:** set the dark point. With dark clothing in the frame, stay around 0 to -8 and protect it with a luminance-range mask; go lower only for intentional low-key looks.
- **Contrast:** add global contrast for punch (+10 to +30); prefer the tone curve for finer control. Watch that contrast doesn't push dark clothing into pure black.
- **Tone curve:** a gentle S-curve adds punch; lifting the black point gives a matte or film look; lowering the top point softens highlights. Use a matte lift only when the chosen look is matte or film, keep it small, and add contrast elsewhere so the image doesn't go flat.

### Presence
- **Texture:** + for landscapes, architecture, food; small or negative for skin.
- **Clarity:** + adds midtone punch and drama (landscape, street, B&W); keep low or negative on faces.
- **Dehaze:** + cuts haze and adds depth (+5 to +25); - softens for dreamy looks. Too much turns skies dark and color harsh.
- **Vibrance before saturation:** vibrance (+10 to +35) protects skin; use saturation lightly (-10 to +10) or to pull the whole image back.

### Color (HSL / color mixer)
This is where a pro edit separates from a basic one. Shape the palette:
- **Skin (orange, red):** keep orange hue near natural; reduce orange saturation slightly if skin is too hot; lift orange luminance a little for glowing skin.
- **Sky (blue):** deepen with lower blue luminance; shift hue slightly toward teal or toward deeper blue depending on the look. When warming a whole photo, keep the sky blue with a sky mask (temp down, saturation up) so it doesn't turn cream.
- **Foliage (green, yellow):** pull green hue toward yellow for warm, toward teal for cinematic; often reduce green saturation so it doesn't fight the subject.
- **Distractions:** desaturate or darken colors that pull the eye from the subject. When people are in the frame and the distracting color is red, orange or yellow, do this locally (background mask) rather than with the global mixer, so skin keeps its color.
- Aim for 2 or 3 main colors that work together (complementary or analogous), not every color at full strength.

### Black and white
- Use the B&W mix to place tones: orange and red up for bright, glowing skin; blue down for darker skies; set clothing and background apart in tone so the subject separates.
- Add contrast with the curve and local light (masks) rather than clarity on faces. Keep a true white and a true black, and keep texture in dark clothing.

### Color grading (split toning)
- **Shadows:** hue for mood (teal or blue 190 to 230 for cinematic and moody; warm brown for vintage). Saturation 5 to 20 (up to 30 in the adaptive version).
- **Midtones:** usually light or none; can warm skin slightly.
- **Highlights:** warm (35 to 55) for golden and cinematic; cool for winter or clinical. Saturation 5 to 20 (up to 30 in the adaptive version).
- **Balance and blending:** balance toward shadows for moody looks, toward highlights for bright looks.
Check skin after grading with face crops beside the original. If faces shift color, protect them with a color-range mask on the skin tones that brings hue and saturation back, or ease the grading, then check again.

### Local work (masks)
This is the biggest step from good to professional.
- **Subject:** small exposure lift (+0.1 to +0.3), a little clarity or texture.
- **Sky:** pull exposure or highlights, add a bit of saturation or dehaze (not where the sky is clipped behind detailed structures).
- **Background:** slightly darker or less saturated to push the subject forward. Check what the mask actually covers: an inverted subject mask can include large bright areas (pavement, sky, stone), and darkening them dims the whole photo. If a subject mask picks up every person in the frame, use radial or brush masks around the real subject instead.
- **Deep shadows:** a luminance-range mask on the darkest tones recovers texture in black clothing and hair without lifting the whole image.
- **Check every mask's effect:** render after each mask. Very bright areas may need stronger values (-0.5 or more) to show, while large areas need gentler ones.
- **Faces and eyes:** brighten eyes subtly; soften skin texture slightly; never plastic.
- **Radial or linear gradients:** guide light toward the subject, darken bright corners and edges.

### Finish
- **Vignette:** subtle darkening (-5 to -25) to hold the eye; stronger for dramatic.
- **Grain:** fine and even, sized to the look and the photo's resolution, checked at 100% so it reads as texture rather than noise. Natural versions stay clean; creative versions usually take a light grain.
- **Sharpening:** moderate with masking so only edges sharpen.
- **Noise reduction:** for high ISO and lifted shadows; don't smear detail.