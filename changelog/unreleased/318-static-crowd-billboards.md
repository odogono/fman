---
type: perf
scope: view
section: changed
---

**Match highlights draw faster by keeping the crowd static between frames.**
The crowd in the stands is now sorted and uploaded to the GPU only when the
ground or cheering state changes, instead of every animation frame (#318).
