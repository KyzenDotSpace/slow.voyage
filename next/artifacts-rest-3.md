# Next task: the same calm picture for less, and five known faults

Your work is reviewed and very good: 91 stray pixels down to 0. It is published as step 39 (origin/land/39-far-detail) and gets its timing on a real card now. Do not change work/artifacts-rest-3 any more. New work branch: work/calm-cheap, started from origin/land/40-road-look (newest main, shorter start, long steps, your work, the new look of the road), with its own report. If that branch is gone, its work is in main: start from main. All rules of your first task still hold.

## 1. Win back the processor time

Your report expects up to 0.4 ms more a frame, most of it from draw calls, because far squares overlap for 2.4 s instead of 0.4 s. The limit is 0.3 ms in forest and jungle. Goal: no more draw calls than before step 39 (count against origin/land/38-long-steps) with the same calm picture. Find out first which draws are added (picture, mirror, shadow) and in which of them the overlap can be seen at all. Ideas, take what measures best: the mirror and the shadow map take only one of the two squares; squares that overlap are drawn by one call where they share a material; squares that nobody sees, because a hill hides them or they lie behind the camera, swap at once. Stray pixels, sudden changes and open places must stay at 0.

## 2. Five known faults of the picture

Find each one, show it in a picture, find the cause, repair it, show the same place again:
- Jungle, third waterfall, near metre 7,095: single white specks in and around the falling water.
- The mist at the foot of waterfalls looks like flat cards when the car passes close by, in jungle, fjord and alpine.
- Forest, near metre 5,128: a bush stands in the pool of the stream. Look for the rule that lets plants into water, not for this one bush, and count plants in water over 20 km in all landscapes before and after.
- Tree trunks in the shade are nearly black by day in forest and jungle. Shaded bark should still show its colour and structure, lit by sky and ground. The dark, dense mood of these two landscapes must stay: the mean light of the picture may change by at most 2 percent. No new texture reads.
- Jungle: leaves of the pachira trees flicker while driving. Measure it over sixty frames in a row, then repair it.

Limits: at most 1 percent more shader sums a pixel and a corner in each landscape, no new pass, no new program built during a drive. Each repair is its own commit with a test that fails without it, so I can take them one by one. If a place has changed since it was noted, say so and go on. Commit part 1 within the first 90 minutes.

Report: as before, with pictures before and after from the same place, the draw calls of picture, mirror and shadow by landscape, and what was not tested.
