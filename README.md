# John Boy · ישר?

A web app for an iPad or phone that checks a tattoo stencil is on straight. It finds the body's shoulders, hips and midline on the
device (MediaPipe Pose Landmarker, bundled in `vendor/` and `models/`). You tap the stencil's top and bottom, and it shows how many degrees it is off and which way to turn it.
Other references: the device's level, or a line you drag. Nothing is uploaded; it works offline once opened (service worker).

Live at https://clever-lily-8c1026.netlify.app (Netlify deploys this repo on every push). Open it, then Safari → Share → "Add to Home Screen". Guide in Hebrew: [INSTALL-HE.md](INSTALL-HE.md).

MediaPipe is © Google, Apache License 2.0 (`vendor/LICENSE-mediapipe`).
