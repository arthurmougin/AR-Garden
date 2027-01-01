// Camera X/Y axes projected onto world gravity. XR may keep its initial
// portrait framebuffer even when the real phone rolls by 90 degrees.
// Rotate the completed composite, never the tracked camera or its projection.
export function shareQuarterTurns(matrix:ArrayLike<number>){
 const rightY=matrix[1],upY=matrix[5];
 if(!Number.isFinite(rightY)||!Number.isFinite(upY)||Math.hypot(rightY,upY)<.25)return 0;
 return Math.round(-Math.atan2(rightY,upY)/(Math.PI/2));
}
