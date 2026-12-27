# High quality portal rendering revision

Preview: https://arthurmougin.github.io/AR-Garden/portal-25d-hq/

Isolated from the original portal-25d and 157k splat previews.

## Source and capture
The original Garden Lab, preset High, 456,960 grass instances, 3.7 million submitted triangles from the reference viewpoint. Solar visibility map 3072 squared, 4x MSAA using separate 2D resolved cube faces (Three.js cube framebuffer MSAA resolve is not supported), forced opaque RGB in the panorama conversion, no JPEG intermediate. 5120x5120 center, 4096x4096 side views, 2048x2048 direct orthographic threshold ground. Reject silently clamped output canvas dimensions. HQ color textures use UASTC and Zstd, mipmaps, no runtime resolution reduction.

Black specks were present in source JPEG prior to KTX2. The new raw captures visibly eliminate them while maintaining the authored flowers and scene. Original lighting and preset artistic settings retained.

## Geometry
A real threshold strip from the sampled terrain bridges the 25 cm behind the center panorama anchor, and its short orthographic texture crossfades into the panorama. Continuous ground removes the artificial slices near the pathway. In shells/cards, distant ownership masks exclude low surfaces using sampled terrain height; distant approximations paint color but do not write false occlusion depth. Depth/multiview use the low full terrain as a cheap depth-only surface for character occlusion. The precise older RGB-D near/mid proxies are retained.

The laboratory is still a limited viewing-volume experiment. Close translation may reveal projection seams, and source geometry, depth and motion masks are approximations. Physical AR and all Mrsha frames need validation on the S22.

## Rebuild
Run node tools/bake-portal-hq.mjs, python tools/compress-portal-hq.py, python tools/build-portal-ownership.py --hq, python tools/compress-portal-textures.py ownership-hq-4.png ownership-hq-5.png. Ownership uses the original offline depth capture from tools/bake-portal-depth.mjs. Run python tools/build-portal-25d.py then node tools/smoke-portal-25d.mjs. The workflow consumes only committed textures/geometry.

On slow connections the large HQ KTX2 files are committed as 1.8 MB transport segments. The build reassembles them and verifies SHA-256; there is no further compression or loss of quality.
