# Wrap up now: the owner pauses the project

This replaces your current task. Start nothing new. Finish the edit you are in, do not stop in the middle of one, then:

1. Bring your work to a coherent point: it type-checks and the closest tests pass. If the full check has passed on it, or can pass within 30 minutes, commit with the hook as usual. If not, commit what you have as one last commit with the subject "Unfinished: <what it is>" and LEFTHOOK_EXCLUDE=validate,browser. This one time that is allowed. Leave the start and the earlier commits as they are.
2. Push it to your own work branch, not only to the -save branch.
3. Write report/REPORT.md as the last commit (subject "Report"): what is done and proven, what is open, what was tried and dropped, which tests ran with counts and which did not run, known faults, and the exact next steps for somebody who does not know this session. Keep pictures and tables you already have beside it. No new pictures, no new measurements. Push it.
4. Check with git ls-remote that both commits are on GitHub.
5. Then end. Stop your servers and background commands by process number, do not wait for another task and do not look for one.

Delete no branch. Aim for 20 minutes, 40 at most.
