---
section: fixed
---

- **Approval cards no longer call some risky commands safe.** Deleting commands written with options in front (`git -C repo clean -fdx`, `sudo -u root rm -rf dir`, `env -u VAR rm -rf dir`) are now recognised as permanent deletions. A move out of the Trash by way of `..` no longer counts as "goes to the Trash", and `git reset --hard` now says it throws away all uncommitted edits.
