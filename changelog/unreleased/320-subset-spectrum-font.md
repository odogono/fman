---
type: perf
scope: view
section: changed
---

**The Spectrum font is much smaller and text shows straight away while it loads.** The bundled font is now a subsetted WOFF2 file (4.3 KB instead of 92 KB), trimming the first-visit download and offline cache, and pages display text immediately instead of hiding it until the font arrives (#320).
