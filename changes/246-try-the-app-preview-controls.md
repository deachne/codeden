---
section: added
---

- **Try the app, in one tap.** Pull request views, a factory item's page and the Spot-checks list now have a **Try the app** button that starts the project's app from that pull request (a merged one runs from the branch it went into), the same preview the project manager can start. While it runs, **Open preview** shows the app (it works from a phone too) and **Stop preview** removes it. A project that doesn't say how its app starts yet gets a plain-words note instead. New routes: `POST`, `GET` and `DELETE /api/projects/:id/preview`.
