import type { Camera, Object3D } from "three";
export const enabled:boolean;
export function activate(uiFeedback?:boolean):Promise<void>;
export function deactivate():void;
export function prepareHomeIntro(syncToTheme?:boolean):void;
export function line(index:number):void;
export function seek(mode:"screen"|"ar",seconds:number):void;
export function close(mode:"screen"|"ar"):void;
export function portal(args:{mode:"screen"|"ar";camera:Camera;door:Object3D;world:Object3D;avatar:Object3D;avatarTime:number;openness:number;doorTime:number;doorSpeed:number;opened:boolean;opening:boolean;appearing:boolean;now:number}):void;
