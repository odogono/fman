---
type: perf
scope: view
section: changed
---

**Waiting at a prompt no longer saves the game every second.** The autosave is still written as soon as you answer, move to another screen, a pause or the highlights end, or you leave the page. While a match or a pause is running it is also saved each second, but only once the browser has a moment to spare, so it no longer interrupts the animation (#316).
