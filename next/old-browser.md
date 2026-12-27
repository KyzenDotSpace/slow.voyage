# Next task: join the finished work of the other sessions

Work branch: work/join-3, from origin/land/29-fewer-passes, with its own report. The task about the car is done and good.

Six pieces of work must become one line of commits, one commit for each piece, in this order. Each keeps its own message (the subject and body of its first code commit, completed where later commits add something).
1. The car of the player: f5a8fb90 (work/car-lean-3).
2. Traffic, people and animals: all code commits of origin/work/traffic-lean-2 after d1523ee6. Clash in long-drive.test.ts: the new start has the right test already.
3. Long steps: all code commits of origin/work/long-steps-2 after eb464849. It clashes with 2 in traffic.ts.
4. Ground and road, second round: all code commits of origin/work/ground-3 after 4d5dab7a.
5. The new look of the road: bba21d43, 653a92f7 and later code commits of origin/work/road-merge-2. It clashes with 4 in road-surface.ts and ground-blocks.ts. The look of 5 stays exactly, every saving of 4 stays wherever the look does not need the read. Snow is in the text only in winter.
6. Far detail: all code commits of origin/work/artifacts-rest-3 after eb464849. Clash in roaming-meadow.test.ts.
Some of these sessions still work. Begin with the pieces that are pushed, fetch before each piece, and at the end take over what came later. Do not wait for a session: join what is there and say in the report which commit of each branch is in.
For each piece: read both sides of a clash and keep the intent of both, run the test files it touches, types and lint, then commit. Shader text of one piece may name things that another has renamed without a clash: draw one picture of each landscape by day, in rain and at night after each piece and compare it with the sum of what the piece showed alone.
Full check: after piece 3 and after the last one. Browser tests with the software renderer at the end. No program built late or twice, no upload over 1 MB in a frame.
Report: a table with one line for each piece (commit, tree, what clashed, how it was solved), and one patch for each piece that takes it out alone. Push after each piece.
