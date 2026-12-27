# Calm detail, clean edges, whole crowns, on the faster start

Branch `work/artifacts-rest-3`, from `land/29-glow`. Three code commits and this report.

## What was wrong

- Far cliffs and woodland changed their detail in one step.
- Sky showed through a hill while it changed detail, when its ground was built late.
- Open country grass arrived by the square.
- Far poles broke into floating pieces.
- Grass tips finer than a pixel sparkled.
- Colours at the edge of a shape were read outside the shape. That gave single black or glowing pixels.
- The crowns of the monsoon jungle had curly holes against the sky, by day and in rain (seed 42, near metre 4,892).
- On the wet road a very weak reflection was mistaken for the mark that switches the ambient shade off on glass. That drew light strips from the rear tyres under the bumper and a ragged patch that travelled with the car.

## What changed

Commit 1, "Far detail stays calm and ground edges stay clean":

- Far cliffs and woodland change detail over 2.4 s, near ones over 0.4 s.
- A swap never shows the sky. Only a square with enough distance left gets the slow swap. When a square is taken away near the car, what replaces it is whole at once. A square that has to leave halfway through its arrival counts as whole first.
- Open country grass grows in.
- Far poles stay whole.
- Grass tips finer than a pixel are left out.
- Colours are read inside the covered part of a pixel, also in the short shader of the far mountains.
- Impossible light is written as black. The small addition to `covered-colour.ts` and its test is in this commit.
- The artifact check counts stray pixels. It also runs again: on the start it still asked for a part of the picture chain that has been renamed.

Commit 2, "Crowns against the sky end in leaves instead of curly holes":

- The cut of a crown rim follows the line from the heart of the crown outwards. It can shorten a rim but never opens a hole behind it.
- The rim follows the leaves of the picture.
- The text is shorter than the prepared one, because that one cost 4.2 percent in the depth pass. A test compares both forms at 4,000 places.
- The cut reads only the picture of the leaves. A first version read the tinted colour. Rain changes that tint in one of the two passes over a crown and not in the other, and that gave black specks in the rain. A test now forbids it.

Commit 3, "Wet road keeps its shade behind the wheels":

- A reflection weaker than one percent is written as none, so it can no longer be mistaken for the mark of glass.
