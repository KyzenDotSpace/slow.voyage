# Follow-up for road-merge-2: white glare with black bars on far water

Do this after your report. Start from the last code commit of work/road-merge-2 and push to the same branch, as one commit of its own plus an updated report.

The fault is live on main and older than the last ten steps: fjord, rain, chase camera, high, seed 42, software renderer. Along the horizon the far water shows black bars and dashes, 4,207 black pixels at 1280 by 720, with a wide white glow around them. The picture and the scripts are on origin/work/stack-look (report/fjord-rain-old-glare.jpg) and origin/work/stack-look-save.

The likely cause: the water reads the reflection cube (probeSoft in src/game/water.ts), and far road pixels at the horizon are not a number in it. You repair those in your second commit.

1. Draw the same frame before and after that repair. Count pixels that are not a number, infinite or black, in the scene target before the glow.
2. If the fault is gone, write a check that draws or computes this case and would have found it.
3. If it stays, find the term that makes it and mend it where it arises. No clamp at the end that only hides it.
4. Look for the same kind of fault in the other landscapes, in rain, at sunset and at night: count such pixels in the scene target and in the cube over 60 frames each.
