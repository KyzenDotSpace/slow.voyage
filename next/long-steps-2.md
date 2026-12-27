# Next task: a test that depends on the clock

Do this after your report. Work branch: the same, work/long-steps-2, as one more commit, with the report updated.

On main one existing unit test fails in about 1 of 18 runs when the machine is busy, because src/game/far-shores.ts ends its piece of work after 1.5 ms of real time and the test expects a fixed amount of work. Find every test that depends on real time in this way (run each file that uses FarShores, Steps with a time limit or performance.now twenty times beside a load on all cores). Give the code under test a clock that the test can hand in, or let the test run the steps to their end. Loosen no expectation and raise no time limit. Prove it with forty runs under load.
