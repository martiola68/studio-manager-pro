import fs from "node:fs";

const path = "src/components/TopNavBar.tsx";
let source = fs.readFileSync(path, "utf8");

source = source.replace(
  `{ label: "Utilità", icon: <Key className="h-4 w-4" />, children: [`,
  `{ label: "Accessi telematici", icon: <Key className="h-4 w-4" />, children: [`
);

source = source.replace(/(href: "\/(?:accesso-portali|cassetti-fiscali)"[^\n]*?groupLabel: )"Utilità"/g, '$1"Accessi telematici"');
source = source.replace(
  `if (pathname?.startsWith("/accesso-portali") || pathname?.startsWith("/cassetti-fiscali")) return "Utilità";`,
  `if (pathname?.startsWith("/accesso-portali") || pathname?.startsWith("/cassetti-fiscali")) return "Accessi telematici";`
);

if (!source.includes(`label: "Accessi telematici"`)) {
  throw new Error("[accessi telematici] voce menu non rinominata");
}
if (!source.includes(`return "Accessi telematici";`)) {
  throw new Error("[accessi telematici] resolver ribbon non aggiornato");
}
if (source.includes(`label: "Utilità", icon: <Key`)) {
  throw new Error("[accessi telematici] vecchia etichetta Utilità ancora presente");
}

// Utilità è un gruppo distinto da Accessi telematici.
if (!source.includes(`href: "/utilita"`)) {
  const marker = `          { label: "Cassetti fiscali", href: "/cassetti-fiscali", icon: <FileText className="h-4 w-4" />, groupLabel: "Accessi telematici" },\n        ]},`;
  if (!source.includes(marker)) throw new Error("[utilita] gruppo accessi telematici non trovato");
  source = source.replace(marker, marker + `\n        { label: "Utilità", icon: <BarChart3 className="h-4 w-4" />, children: [\n          { label: "Utilità", href: "/utilita", icon: <BarChart3 className="h-4 w-4" />, groupLabel: "Utilità" },\n        ]},`);
}
if (!source.includes(`if (pathname?.startsWith("/utilita")) return "Utilità";`)) {
  const resolver = `if (pathname?.startsWith("/accesso-portali") || pathname?.startsWith("/cassetti-fiscali")) return "Accessi telematici";`;
  if (!source.includes(resolver)) throw new Error("[utilita] resolver non trovato");
  source = source.replace(resolver, `if (pathname?.startsWith("/utilita")) return "Utilità";\n    ` + resolver);
}

fs.writeFileSync(path, source, "utf8");
console.log("✓ Operatività: Utilità rinominato in Accessi telematici");
