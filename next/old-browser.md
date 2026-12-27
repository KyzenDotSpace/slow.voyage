# Next task: the fjord must look like a photograph

The joined line is reviewed and very good; it is being split into three steps and goes live after a timing. Do not change work/join-3 any more. New work branch: work/fjord-real, started from the newest origin/main, with its own report. All rules of your first task still hold.

The owner says that only the jungle and the old forest look real, and that the other landscapes do not look real at all. Your landscape is the fjord. Others do the desert (work/desert-real), the canyon (work/canyon-real) and the highlands (work/highlands-real-3) in the same way. Keep to the fjord.

1. Take stills of the fjord on the start build at 400, 1100, 2400, 5600, 8000, 14800 and 19900 m, from behind and from the seat, at noon, dusk, night and in rain, a few in winter and fog. Judge each on a scale of 1 to 10 as a photograph, with one sentence of reason, and be strict. Write down the three largest things that give it away over the whole set. Likely places to look: the water (colour by depth, small waves near and calm far away, the line where it meets the shore, wet stones and seaweed at that line), the grass slopes (one flat green), the bare gravel edge of the road, the far shore and its houses, the plain look of the mountains above it.
2. Repair those three, the largest first, and stop there. Small things go into a list at the end of the report.
3. The same views again beside the start build, judged again.

How:
- Text for the ground goes into the ground shader of the fjord only, in a file of its own that is joined in when the shader is written, never behind a switch that other landscapes compile too. See desert-surface.ts on origin/work/desert-real for the way in, so that all can stand side by side. A test proves that the ground text of the six other landscapes is letter for letter the same as before. For the water the same: other landscapes with water keep their text.
- Limits by count: at most 3 percent more weighted sums for each pixel of ground and of water in the fjord than the start point, no more texture reads, no new pass. Put slow changes on the corners of the mesh.
- Driven ground, collisions and the driving line do not change.
- A new look of the road and calmer far detail go live soon from work/join-3. Do not work on the road itself.
- Commit 1 with the largest repair within the first 90 minutes.
