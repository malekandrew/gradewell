Gradewell has measured the versions you exported against the original photo and found these problems:

{{findings}}

Fix each listed version:

1. Restore that version's develop settings from the ones you saved with `get_develop` (or rebuild it from the saved natural settings), so you start from the version as you exported it.
2. Find the settings behind each finding and correct them. Some starting points:
   - Whites went grey or highlights blew: look at the bright areas at 100%. Recover only the ones that hold detail, and bring whites back up so clean white areas read white again.
   - Darker or flatter than the original: raise exposure or whites, deepen blacks, and add contrast with the tone curve until the version is at least as lively as the camera file.
   - Crushed shadows: lift blacks or shadows, or use a luminance-range mask on the darkest tones, until dark clothing and hair show texture again.
   - Skin shifted, paler, more saturated or darker: compare face crops with the original and the natural version, then bring skin back with a colour-range mask on the skin tones or by easing the look's colour grading.
3. Run your full check from the grading task again on the fixed version, then export it again to the same file name in the work folder.

When a finding describes something you chose on purpose for this photo (a deliberately darker, low-key mood, for example), keep it and explain the choice in that version's review.

Leave the versions that are not listed as they are. Then reply with only the same JSON object as before, listing every version, the unchanged ones too, with each fixed version's review saying what the measurement found and what you changed.
