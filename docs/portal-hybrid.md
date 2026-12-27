# Native terrain hybrid portal R&D

The hybrid mode is an independent preview, leaving all prior portal previews untouched. It starts with the exact reference terrain as one continuous surface, rather than a coarse grid or disconnected depth slices.

* Original sculpted terrain plus dry/pond surfaces: 11,038 triangles. The path is part of the authored terrain surface, using its original narrow mask and high-quality baked lighting.
* Exact inner dome shell: 14,208 triangles. Timber ribs and ivy are baked into the clean environment texture, with the original high capture settings (5120 x 5120, 4x MSAA).
* Original authored trees, acacia, mushroom groups, forest, statues and other props: separate depth-fitted card cloud, 2,946 triangles. The alpha ownership mask is captured from the reference scene, and the same objects have been removed from the background.
* Flowers: existing 2,474-triangle relief layer at authored positions. Near grass: 2,041 filtered, masked depth triangles derived from the previous RGB-D mesh. No additional procedural grass or invented assets. Use ?grass-relief=0 to compare the ground without those near grass proxies.
* One 5120 x 5120 ETC1S q255 foundation and a cropped 2988 x 672 appearance atlas (339,242 bytes). The atlas is a crop at the native capture definition, not a rescaled image. Previous full panorama, top-down ground map and lateral views are not requested in the default hybrid mode. The mandatory assets are loaded only for rendering this mode; the other comparison modes lazy-load their own data.
* At 1080 x 2400 on PC, the hybrid recorded 60 FPS, 11 calls and 38,581 triangles with the door open and Mrsha off. This is a desktop flat test; WebXR on the S22 still needs physical validation. Visual checks at different camera positions and avatar load passed; not all pose views were independently verified on a real device.

Next project stages, after validating visual quality: WebXR environmental lighting through the doorway and on the door material; then UX polish and integration of the final experience. No placement or door animation changes are part of this R&D branch.

## Lower aperture correction

The exact terrain lip at source X=-58.995 measures 25.8–30.6 mm above the original aperture bottom. The former stencil extended 12 mm below the door, exposing the baked background beneath the ground. The lower edge now sits 60 mm above the original frame base (72 mm higher than before): the top/side overlap and stencil depth remain unchanged, as do the door and garden transforms. A small allowance covers close-range parallax from the 8 mm stencil-to-clipped-terrain separation. Compare with ?stencil-bottom=-0.012 (old bottom), or test a custom offset in metres (e.g. ?stencil-bottom=0.045).


## Approved visual preset (27 December 2026)

The exact exported lab configuration is versioned in experiments/grass-lab/approved-preset.js. All approved hybrid colors, prop and flower ownership, and grass ownership were recaptured from the full reference scene: 514,023 grass instances, 4,011,719 source triangles. Color and prop/flower masks are captured with 3072px cube faces, 4x MSAA, 5120px final angular textures. The grass mask is 2048px. Source time and wind are frozen for consistent captures; Mrsha and her local light are excluded. Runtime wind remains the existing inexpensive shader motion and the dedicated WebXR lighting pass is still pending.

The final clean foundation is 2,629,866 bytes; the appearance crop is 2988 x 672 (341,061 bytes). Geometry uses 11,038 terrain, 14,208 dome, 2,944 prop, 2,424 flower, and 3,651 grass relief triangles. New final ownership maps are loaded only in hybrid; legacy comparison modes retain their previous bake. The final default hybrid does not request legacy textures. The full portrait flat smoke test recorded 59.99 FPS, 11 calls, 40,139 triangles at 1080 x 2400 on PC. All eight modes passed. Physical WebXR on the S22 remains to be verified.

Separate preview: portal-hybrid-final/. Prior portal-hybrid/ remains untouched. Reproduce captures with node tools/bake-portal-final.mjs, then use PORTAL_WORK=.gaussian-work/portal-final, PORTAL_DEPTH=.gaussian-work/portal-depth-final, PORTAL_ASSETS=.gaussian-work/portal-final-assets with the four build scripts.
