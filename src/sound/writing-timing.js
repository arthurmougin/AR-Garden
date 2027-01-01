// Recording-aligned schedule shared by the visual reveal, Sound Lab, and live audio.
// Start times are relative to the beginning of the writing; source trim is independent.
// Terrible uses separate excerpts of the same cleaned recording, preserving real pen lifts.
export const WRITING_RECORDINGS=[
 {id:1037,start:0,trim:0,clipEnd:1.635,file:"mrsha-the.wav",volume:6.5},
 {id:1053,start:1.935,trim:0,clipEnd:2.775,file:"mrsha-great.wav",volume:8},
 {id:1038,start:5.01,trim:0,clipEnd:1.551,file:"mrsha-and.wav",volume:8},
 {id:1039,start:6.861,trim:0.055,clipEnd:0.235,file:"mrsha-terrible-clean.wav",volume:2.85},
 {id:1040,start:7.076,trim:0.235,clipEnd:0.54,file:"mrsha-terrible-clean.wav",volume:2.35},
 {id:1041,start:7.551,trim:0.71,clipEnd:1.015,file:"mrsha-terrible-clean.wav",volume:3.25},
 {id:1042,start:8.011,trim:1.17,clipEnd:1.3,file:"mrsha-terrible-clean.wav",volume:3.23},
 {id:1043,start:8.266,trim:1.425,clipEnd:1.55,file:"mrsha-terrible-clean.wav",volume:2.67},
 {id:1044,start:8.681,trim:1.84,clipEnd:2.65,file:"mrsha-terrible-clean.wav",volume:4.29},
 {id:1045,start:9.761,trim:2.92,clipEnd:3.73,file:"mrsha-terrible-clean.wav",volume:4.82},
 {id:1046,start:10.871,trim:4.03,clipEnd:4.24,file:"mrsha-terrible-clean.wav",volume:6.78},
 {id:1047,start:11.301,trim:4.46,clipEnd:5.21,file:"mrsha-terrible-clean.wav",volume:6.96},
 {id:1048,start:12.351,trim:5.51,clipEnd:5.82,file:"mrsha-terrible-clean.wav",volume:6.45},
 {id:1049,start:12.911,trim:6.07,clipEnd:6.32,file:"mrsha-terrible-clean.wav",volume:5.84},
 {id:1050,start:13.286,trim:6.445,clipEnd:6.56,file:"mrsha-terrible-clean.wav",volume:5.12},
 {id:1051,start:13.476,trim:6.635,clipEnd:6.81,file:"mrsha-terrible-clean.wav",volume:3.95},
 {id:1052,start:14.051,trim:0.043,clipEnd:2.8,file:"mrsha-strock.wav",volume:4.54},
].map(s=>({...s,duration:Math.round((s.clipEnd-s.trim)*1000)/1000}));
export const WRITING_DURATION=Math.round(Math.max(...WRITING_RECORDINGS.map(s=>s.start+s.duration))*1000)/1000;
export const WRITING_START=10.35;
// Preserve the previously approved soundtrack ending/fade. Then add three
// full seconds of garden-only breathing room before the next performance.
export const MR_FINAL_HOLD_SECONDS=3;
export const MR_REST_SECONDS=3;
export const MR_PERFORMANCE_DURATION=WRITING_START+WRITING_DURATION+MR_FINAL_HOLD_SECONDS;
export const MR_DURATION=MR_PERFORMANCE_DURATION+MR_REST_SECONDS;
