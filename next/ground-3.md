# Next task: a change of season

Do this after your report. Work branch: the same, work/ground-3, as one more commit only if something needs repair, with the report updated.

Your first step writes snow into the text of ground and road only in winter, so a change of season now asks for new shader programs. Check on the software renderer, in all landscapes that have snow in winter: summer to winter and back in Settings during a drive, at day and at night. Count the programs built, when they are built, and the longest frame. The new programs must be made ready in the background before they are shown (see precompile in src/game/engine.ts); until then the old picture stays, and never a black or missing ground. Do the same with a start in winter and with the change of landscape.
