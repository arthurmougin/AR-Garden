export type ExperienceManifest = {
  garden: string;
  sky: string;
  door: string;
  doorKtx2?: string;
  gardenEntrance: [number,number,number];
  gardenYawRadians: number;
};

const defaults: ExperienceManifest = {
  garden: "assets/models/garden/garden-no-sky-gpu-instanced.glb",
  sky: "assets/models/garden/garden-sky-only.glb",
  door: "assets/models/door/door-open-animated.glb?v=door-textures-20261225",
  doorKtx2: "assets/models/door/door-open-animated-ktx2.glb?v=door-ktx2-20261225",
  gardenEntrance: [-59.5, -1.809, 0],
  gardenYawRadians: Math.PI / 2,
};

export async function getExperienceManifest(): Promise<ExperienceManifest> {
  const url = new URL(import.meta.env.BASE_URL+"assets/experience.json",location.href);
  try {
    const response = await fetch(url);
    if(!response.ok)throw new Error("Manifest fetch: "+response.status);
    const raw:unknown=await response.json();
    if(!raw||typeof raw!=="object")throw new Error("Invalid manifest");
    const values=raw as Record<string,unknown>;
    for(const key of ["garden","sky","door"]) {
      if(typeof values[key]!=="string"||!values[key])throw new Error("Invalid asset path: "+key);
      if(/^https?:\/\//i.test(values[key] as string))throw new Error("Assets must be same-origin");
    }
    if(values.doorKtx2 !== undefined && (typeof values.doorKtx2 !== "string" ||
      !values.doorKtx2 || /^https?:\/\//i.test(values.doorKtx2)))
      throw new Error("Invalid KTX2 door asset path");
    const coords=values.gardenEntrance;
    if(!Array.isArray(coords)||coords.length!==3||!coords.every(n=>typeof n==="number"&&Number.isFinite(n)))
      throw new Error("Invalid garden entrance");
    if(typeof values.gardenYawRadians!=="number"||!Number.isFinite(values.gardenYawRadians))
      throw new Error("Invalid garden yaw");
    return {...defaults,...values} as ExperienceManifest;
  } catch(error) {
    console.warn("Using default asset configuration:",error);
    return defaults;
  }
}
