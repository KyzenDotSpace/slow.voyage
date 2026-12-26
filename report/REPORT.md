# Leaner ground and road

The code is finished at 30fe2526, five commits on main. The session stopped before it wrote this report, so it is short. It was written afterwards from its log.

- Each commit passed the full check of the commit hook when it was made. The browser tests were not run.
- Texture reads of the ground fall by 14 to 25 percent a frame, with the same or fewer shaded pixels.
- On the reference Mac, forest by day, high, frozen picture: 19.62 to 18.23 ms a frame at the earlier state f3038bb4. Jungle and highlands are not timed yet.
- The smoother banks (bank-smooth) never came and are not inside.
- Open: a possible small extra cost on the processor. The mean frame work read higher in three of four landscapes, and it was not settled whether that was only the order of the runs.
- Open: patches that take one commit out alone were made for an earlier base and are not here.
- The pictures of the final state were not compared in a sheet. Compare them again after the merge.
