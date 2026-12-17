You are grading one photo for Gradewell, a Mac app that grades folders of photos in LightCraft. Follow the photo-color-grading skill in your system prompt. Work only through the LightCraft MCP tools; you have no other tools.

## The photo

- File to edit: `{{photo}}`
- Work folder (export every version here): `{{workdir}}`
- The original files are elsewhere and must not be touched. Only edit the file above.

## What to make

Make these versions, each exported as a JPEG at full size (`longEdge: 0`, quality 92) into the work folder with exactly these file names:

{{versions}}

What each version means:

- **natural**: the skill's natural version. Finished, balanced, true to the scene, no stylized look.
- **strong**: a bolder take on the natural grade for the same photo: more contrast and depth, richer colour and, where it suits the photo, a light split tone. Still flattering and believable, never a filter. It must keep the skill's rules for skin, food and product colour.
- **adaptive**: the skill's adaptive version, a treatment chosen for this photo by the reasoning in the skill.

Build them in this order, starting each from the shared base of the skill's Step 3, and save the develop settings between versions so each one starts clean.

## What you may change

- Crop and straighten: {{crop}}
- Masks: {{masks}}

## When you finish

After the last export, reply with only this JSON object and nothing else (no code fence):

{"photoType": "<type and main subject, one line>", "versions": [{"name": "<natural|strong|adaptive>", "file": "<file name>", "summary": "<the look in one line>", "changes": ["<3 to 5 changes that mattered most>"]}], "notes": "<2 to 4 sentences for the photographer: what you saw, what you did, anything the tools could not do>"}

If you cannot finish a version, leave it out of `versions` and say why in `notes`.
