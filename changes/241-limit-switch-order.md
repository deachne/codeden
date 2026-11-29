---
section: fixed
---

- **An automation no longer gets stuck when a usage-limit switch gives up.** When a session hit its provider's usage limit and the automatic switch to another provider could not move the work (the handoff failed), the automation or recipe run stayed "running" forever. The run is now settled from its session as soon as the switch lets go. The switch also now starts before the automations, the factory and the retry service.
