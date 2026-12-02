---
type: fix
scope: sim
section: fixed
---

**You can always leave Borrow by entering 0.** If the club owed more than its credit limit, for example after a relegation or during a grace period, the Borrow prompt refused every amount, 0 included, and the game was stuck there, even after a reload. Entering 0 now leaves the prompt and changes nothing (#312).
