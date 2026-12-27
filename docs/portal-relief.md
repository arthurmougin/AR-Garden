# Portal relief R&D

Based on the HQ mobile preview. The previous portal-25d-hq deployment is left unchanged.

* Doorway samples the reference garden 0.50 m farther inside. Source-coordinate clipping preserves the original real-world stencil and frame. The grass-free threshold blend is now confined to the region behind the capture anchor.
* All five modes share the continuous near/far terrain. Even the panorama has a 3D floor. Multiview keeps horizontal surfaces on the central projection for path continuity.
* Original 321 painted flowers are captured as an MSAA 4x visibility mask plus a flower-free patch at the native 5120 angular resolution. A 1160 x 324 RGBA UASTC patch and 2474-triangle adaptive card layer restore actual flower depths (40.58–91.24 m, median 61.07 m). The clean patch removes the same flowers on the old projected surfaces. 95 of 1237 cards use the closest authored flower anchor where sampled depth is ambiguous. No flowers are invented or modeled anew.
* The default is depth shells. Compare cards with ?mode=cards, with flat flowers via &flowers=flat, or with the original entrance reference via &inset=0. Mobile XR still needs physical validation; the internal 1080 x 2400 flat smoke test passes at 60 FPS in every rendering mode.

Native full panorama and lateral textures are unchanged. Only the small new flower patch and geometry are downloaded in addition to the prior assets.
