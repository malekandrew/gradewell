You are grading one photo for Gradewell, a Mac app that grades folders of photos in LightCraft. Follow the photo-color-grading skill in your system prompt. Work only through the LightCraft MCP tools; you have no other tools.

## The photo

- File to edit: `{{photo}}`
- Work folder (export every version here): `{{workdir}}`
- The original files are elsewhere and must not be touched. Only edit the file above.

## How to work

Gradewell exists because a preset can't see the photo and you can. Never apply one fixed look to every photo. Every move must come from what you see in this one.

1. **Look first.** Render the photo and work out what it is before you change anything: the type, the main subject, what the photo is for (a portrait to flatter someone, food to look appetizing, a product to show its true colour, a landscape for depth), the light, the mood it already has, and what is wrong with it. Then decide what this photo needs and what it must not lose: more punch or more warmth, more contrast or gentler light, drama to lean into, faces or dark clothing whose detail must survive. Write that diagnosis down. Every change you make later must trace back to it.
   - A **portrait** is about the person: protect skin tone and face detail first, and judge every other move by what it does to the face.
   - A **landscape** has no skin to protect: put the effort into the land and sky, their colours, depth and separation.
   - A **dramatic** scene (hard light, storm, deep shadow) should stay dramatic: lean into it rather than flattening it into a neutral, evenly lit file.
   - A soft, gentle scene should stay gentle. Don't add punch it doesn't want.
2. **Grade from the diagnosis.** Follow the skill's route for this type of photo. A LightCraft preset may be a starting point only when the diagnosis calls for that look, and you must then adjust it to the photo.
3. **Check the result with your own eyes.** After each version, render it and compare it with the original. Go through the skill's Step 6 checklist: subject first, skin, food or product colour, true whites and blacks, clipping, halos, crushed shadows, and whether it looks duller or darker than the camera file. With people in the frame, look at each face up close: eyes, skin and hair must keep their detail, not fall into shadow or go grey. Look for any trace of a local adjustment: a circle, ring, halo, bright spot or a line where a mask ends. If you can see one, remove or soften that mask. Ask whether the version did what your diagnosis said the photo needs.
4. **Fix what fails, then check again.** If anything fails, change the settings that caused it, render and check again. Repeat up to three passes per version. Export a version only when it passes, or after the third pass with what is still wrong written down.


Make these versions, each exported as a JPEG at full size (`longEdge: 0`, quality 92) into the work folder with exactly these file names:

{{versions}}

What each version means:

- **natural**: the skill's natural version. Finished, balanced, true to the scene and its mood, no stylized look. A dramatic scene stays dramatic and a soft one stays soft.
- **vivid**: a punchy, contrasty, deeper take on the natural grade, pushed in the direction your diagnosis says this photo wants. That might be more punch and depth for a flat landscape, more warmth for golden light, deeper shadows for a dramatic scene, or richer colour for a vivid street. It is not a fixed recipe of extra contrast and saturation. Still flattering and believable, never a filter. It must keep the skill's rules for skin, face detail, food and product colour.
- **adaptive**: a creative filter look in colour, chosen for this photo the way a photographer picks a film stock, then tuned to it. It is never black and white or close to monochrome (black and white is its own version), and this overrides any black and white suggestion in the skill. Work it out in two steps and write both down in the version's summary and changes:
  1. **Pick the look family from the photo's scene, light and mood.** For example: warm matte film for golden light, autumn colour and nostalgic candid moments; cool cinematic (teal shadows, controlled warm highlights) for night, rain and neon; soft pastel or airy for bright, gentle scenes; rich vintage slide film for saturated travel colour; muted moody for overcast streets and quiet scenes; clean, punchy editorial when strong light and graphic shapes carry the photo. These are starting points, not a menu: name the look that fits this photo, even if it's not on the list.
  2. **Tune every part of it to this photo.** How much to fade the blacks, how warm or cool to go, which hues the split tone uses and how strong, how much to pull saturation, the curve, the vignette and the grain size and amount. They all follow from what's in the frame, so two photos with the same family still get different settings. Don't repeat the previous photo's numbers.
  A look that worked well: a sunny autumn street portrait with warm stone, yellow leaves and a yellow cab became a warm, nostalgic matte film look. It used a lifted-black curve so the darkest tones read as soft and faded, gold in the highlights and a light teal in the shadows, a slightly warmer white balance, saturation a touch lower, a soft vignette and fine grain. Skin stayed warm and faces bright, and dark coats kept their texture. It worked because the look came out of the colours and mood that were already in the scene. That look belongs to that kind of photo only and is not a default: a blue-hour skyline, a rainy night street, a snowy morning or a bright beach each need a different family and different settings. Reuse the reasoning (scene → fitting look → tuned values), never the result. If you notice you're reaching for the same look as before, stop and ask what this photo's own colours and mood call for.
  The skill's rules still hold: skin, face detail, food and product colour stay flattering and true, and the result must be clearly different from natural and vivid.
- **bw**: a black and white conversion built for this photo, not a desaturated copy. Use the B&W mix to place each colour's tone so the subject separates from the background (skin bright and glowing, skies darker when they hold shape, clothing and surroundings set apart), then shape contrast with the tone curve and gentle local light. Keep a true white and a true black, and texture in dark clothing and hair. Match the treatment to the photo: rich and contrasty for hard light and drama, softer and brighter for gentle scenes.

Build them in this order, starting each from the shared base of the skill's Step 3, and save the develop settings between versions so each one starts clean.

## What you may change

- Crop and straighten: {{crop}}
- Masks: {{masks}}

Local adjustments must never show. A visible circle, ring, spotlight or hard-edged shape is worse than no local adjustment at all:

- Without a clean AI subject mask, don't draw a radial mask around the subject to brighten it or darken around it. Prefer global moves, luminance or colour range masks, and wide, soft linear gradients across the edges of the frame.
- If you do use a radial mask, make it very large and fully feathered, keep its amount small, and place it so its edge falls where nobody would notice.
- For darker edges, use the vignette with a high feather, never a small or hard circle.

## When you finish

After the last export, reply with only this JSON object and nothing else (no code fence):

{"photoType": "<type and main subject, one line>", "diagnosis": "<what you saw before editing: purpose, light, problems, in 2 to 3 sentences>", "versions": [{"name": "<natural|vivid|adaptive|bw>", "file": "<file name>", "summary": "<the look in one line>", "changes": ["<3 to 5 changes that mattered most>"], "review": "<what your check found and what you fixed, with the number of passes; or what is still wrong>"}], "notes": "<2 to 4 sentences for the photographer: what you saw, what you did, anything the tools could not do>"}

If you cannot finish a version, leave it out of `versions` and say why in `notes`.
