---
section: fixed
---

- **Approval cards judge `git -C <dir> ...` and wrapped `env` commands correctly.** A remote push such as `git -C commit push` is no longer shown as undoable, `git -C repo status` is recognised as read-only, and `env --default-signal rm -rf dir` is no longer missed as a deletion.
