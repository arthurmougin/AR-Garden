import {defineConfig} from "vite";
import {resolve} from "node:path";
import {soundLibraryPlugin} from "./sound-library-server.mjs";
export default defineConfig({plugins:[soundLibraryPlugin()],server:{host:"127.0.0.1",port:5197,strictPort:true},build:{outDir:"dist-sound-lab",rollupOptions:{input:{garden:resolve(import.meta.dirname,"index.html"),soundLab:resolve(import.meta.dirname,"sound-lab.html")}}}});
