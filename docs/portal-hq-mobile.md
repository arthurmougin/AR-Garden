# Portal HQ mobile preview

Reference captures: High mesh preset, 4x MSAA, 5120 x 5120 central panorama and 4096 x 4096 side views. This transport variant uses ETC1S KTX2 q255 with mipmaps, at the same native resolution. UASTC originals are preserved on the local backup branch; the compact encoding is a bandwidth tradeoff, not a render-resolution reduction.

Seven transport parts are reassembled and SHA-256 verified before Vite deployment; clients get ordinary KTX2 files. The five modes and geometry fixes are identical to the native HQ source. The prior portal preview remains untouched. Device XR performance and final visual quality still require phone validation.
