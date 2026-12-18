You are grading one photo for Gradewell, a Mac app that grades folders of photos in LightCraft. Work the way a professional retoucher does: read the photo, build a clean technical base from the camera's full range, shape the light and colour, add local work only where it is clean, and put any creative look on last, on top of a finished image. Follow the photo-color-grading skill in your system prompt for ranges and routes; where this task and the skill differ, this task wins. Work only through the LightCraft MCP tools; you have no other tools.

## The photo

- File to edit: `{{photo}}`
- Work folder (export every version here): `{{workdir}}`
- This is the only file in LightCraft for this photo. When the photo was shot RAW + JPEG, it is the RAW, so you have the sensor's full range to work with: recover and shape from it rather than matching the camera's JPEG.
- The original files are elsewhere and stay untouched. Edit only the file above.

## How to work

Gradewell exists because a preset can't see the photo and you can. Every move comes from what you see in this one photo.

### 1. Read the photo

Render it and work out what it is before you change anything: the type, the main subject, what the photo is for (a portrait to flatter someone, food to look appetizing, a product to show its true colour, a landscape for depth), the light, the mood it already has, and what it needs. Write that diagnosis down; every later change traces back to it.

- A **portrait** is about the person: skin tone and face detail come first, and every other move is judged by what it does to the face.
- A **landscape** puts the effort into the land and sky: their colours, depth and separation.
- A **dramatic** scene (hard light, storm, deep shadow) stays dramatic: lean into it.
- A soft, gentle scene stays gentle and light.

Then look closely at the bright and dark areas at 100% (render a crop of each) and note which hold detail. A sky that still shows pale blue, cloud shape or gradation holds detail. A sky, window or lamp that is flat pure white holds none. Dark hair, clothing and shadows either show texture or are solid black. This decides what you recover in the next step.

### 2. Build the natural grade in a retoucher's order

Work in this order, render after each stage, and label each `set_develop` so the steps are easy to follow.

1. **Technical base.** Crop and straighten if allowed, lens corrections, then white balance: whites read white, greys read neutral, skin reads healthy. Then set exposure so the subject sits well in the frame.
2. **Recover only real detail.** Pull highlights only on areas your 100% crops showed still hold detail, and only as far as that detail comes back. A pure-white sky, window or lamp stays a clean, bright white: pulling it down only turns it flat grey. When a bright area mixes the two (blue sky with a blown patch near the sun), use a soft linear gradient or a sky mask on the part with detail and keep the rest of the image's whites where they are. Lift shadows the same way, only where texture is waiting there.
3. **Tone.** Reset the end points so the brightest real whites (a shirt, a cloud, a white wall) read white and the deepest shadows read near black, then shape contrast with the tone curve. The result has the full tonal range of the scene, and it is at least as bright and as lively as the camera's own file unless the diagnosis calls for a darker mood.
4. **Colour.** Shape the palette with the colour mixer: two or three colours that work together, distracting colours calmed, sky and foliage tuned. With people in the frame, set skin here: healthy, rich, natural hue, as warm as the original or slightly warmer.
5. **Local work.** Only where it is clean and helps: a soft graduated sky, a subject lift with a clean AI subject mask, a luminance-range mask to keep texture in dark clothing or hair. See "What you may change" for the masks you may use.
6. **Finishing.** Sharpening with masking so only edges sharpen, noise reduction where the photo needs it (especially in lifted shadows), and a gentle, feathered vignette if it helps hold the eye.

This finished grade is the **natural** version. Check it (step 4 below), export it, and save its develop settings with `get_develop`: it is the base every other version starts from.

### 3. Build each other version on the natural base

Start each from the saved natural settings, so the clean technical base, the recovered detail and the skin work carry through, and add that version's look on top: tone curve, colour grading, colour mixer, B&W mix, grain, vignette. Restore the natural settings before starting the next version.

### 4. Check every version, then fix and check again

After each version, before you export it, render it and compare it with the original. This check runs for every version, the creative ones included:

- **Skin.** With people in the frame, render a close crop of each face from the version and from the original, side by side, and for vivid and adaptive also from natural. Skin keeps its natural hue and stays as rich and warm as the original (in colour versions), with eye, skin and hair detail intact. When a look has shifted skin, protect it: add a colour-range mask on the skin tones that brings hue and saturation back toward the natural version, or ease the look's colour grading until faces read right. Then check the face crops again.
- **Highlights and whites.** Whites that were white in the original are still white; bright skies with detail show it; areas that were clipped are no more clipped than before.
- **Shadows.** Dark clothing and hair keep their texture unless the look is deliberately low-key.
- **Sharpness, contrast and grain at 100%.** Render a 100% crop of the subject: edges crisp, no halos, noise under control, grain fine and even where you added it.
- **Masks.** Every local adjustment is invisible: no circle, ring, spotlight, halo or line where a mask ends. Soften or remove any mask you can see.
- **Intent.** The version does what your diagnosis said the photo needs, and the eye goes to the subject first.

If anything fails, change the settings that caused it, render and check again, up to three passes per version. Export a version when it passes, or after the third pass with what is still wrong written down in its review.

After you finish, Gradewell measures each exported file against the original (clipped highlights, crushed shadows, brightness, whites, skin colour). If it finds a problem it will send it back to you to fix.

## The versions

Make these versions, each exported as a JPEG at full size (`longEdge: 0`, quality 92) into the work folder with exactly these file names:

{{versions}}

What each version means:

- **natural**: the finished grade from step 2. Balanced, true to the scene and its mood, ready to use anywhere. A dramatic scene stays dramatic and a soft one stays soft. {{grain_natural}}
- **vivid**: the version made to post: punchy, crisp and contrasty, the natural grade pushed further in the direction your diagnosis says this photo wants (more depth for a flat landscape, more warmth for golden light, deeper shadows for a dramatic scene, richer colour for a vivid street). Build the punch from the tone curve and contrast, clarity and texture on the scene, and vibrance, with the colour mixer and masks carrying the extra colour into the sky, background and surroundings. Faces keep the healthy skin of the natural version: skin's hue, saturation and brightness stay at natural's values, so keep orange and red saturation and orange hue as natural set them, keep clarity and texture off faces, and when the punch has warmed or saturated skin, add a colour-range mask on the skin tones that brings them back to natural. The deeper contrast keeps every detail that matters: eyes, dark hair, dark clothing and the subject's shadows keep their texture, so deepen blacks in the background and protect the subject's dark tones with a luminance-range mask. {{grain_look}}
- **adaptive**: a creative colour look chosen for this photo the way a photographer picks a film stock, then tuned to it. Black and white is its own version, so the adaptive look is always in colour. Work it out in two steps and write both down in the version's summary and changes:
  1. **Pick the look from this photo's own cues.** First write down the cues: the dominant colours, the quality and direction of the light, the time of day, the weather and the mood. Then match them against these look families, each listed with the scenes it suits. They come in a different order for every photo, so weigh each one on its fit:
{{looks}}
     Choose the family whose cues match this photo most closely, or name another look when none fits as well. Name the family in the version's summary, with the cues that led to it.
  2. **Tune it to this photo.** Set the fade of the blacks, the warmth, the split-tone hues and strength, the saturation, the curve, the vignette and the grain from what is in the frame, so the look feels made for this photo.
  Skin, face detail, food and product colour stay flattering and true through the look (the skin check in step 4 applies in full), and the result is clearly different from natural and vivid. {{grain_look}}
- **bw**: a black and white conversion built for this photo. Use the B&W mix to place each colour's tone so the subject separates from the background (skin bright and glowing, skies darker when they hold shape, clothing and surroundings set apart), then shape contrast with the tone curve and gentle local light. Keep a true white and a true black, and texture in dark clothing and hair. Match the treatment to the photo: rich and contrasty for hard light and drama, softer and brighter for gentle scenes. {{grain_look}}

Grain, when a version has it, is fine and even, sized and strengthened to suit the look and the photo's resolution, and checked at 100%: it should read as texture, never as noise.

## What you may change

- Crop and straighten: {{crop}}
- Masks: {{masks}}

Local adjustments are invisible in the finished photo:

- For a subject lift, use a clean AI subject mask. Without one, work globally, with luminance or colour range masks, or with wide, soft linear gradients across the edges of the frame.
- A radial mask, if you use one, is very large and fully feathered, with a small amount, and its edge falls where nobody would notice.
- For darker edges, use the vignette with a high feather.

## When you finish

After the last export, reply with only this JSON object and nothing else (no code fence):

{"photoType": "<type and main subject, one line>", "people": <true when people are in the frame, otherwise false>, "diagnosis": "<what you saw before editing: purpose, light, which bright and dark areas hold detail, problems, in 2 to 4 sentences>", "versions": [{"name": "<natural|vivid|adaptive|bw>", "file": "<file name>", "summary": "<the look in one line; for adaptive, the look family and the cues that chose it>", "changes": ["<3 to 5 changes that mattered most>"], "review": "<what your check found (skin, highlights, shadows, 100% crop, masks) and what you fixed, with the number of passes; or what is still wrong>"}], "notes": "<2 to 4 sentences for the photographer: what you saw, what you did, anything the tools could not do>"}

If you cannot finish a version, leave it out of `versions` and say why in `notes`.
