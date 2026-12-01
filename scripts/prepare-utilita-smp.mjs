import { mkdirSync, copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
const require = createRequire(import.meta.url);
const pdfBuild = dirname(require.resolve("pdfjs-dist/package.json"));
mkdirSync("public/utilita-smp", {recursive: true});
for (const name of ["pdf.min.mjs", "pdf.worker.min.mjs"]) copyFileSync(join(pdfBuild,"build",name),join("public/utilita-smp",name));
console.log("✓ PDF.js locale per Utilità SMP");
