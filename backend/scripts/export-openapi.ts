import { writeFileSync } from "node:fs";
import { openapi } from "../src/http/openapi.ts";

writeFileSync(new URL("../../docs/openapi.json", import.meta.url), `${JSON.stringify(openapi, null, 4)}\n`);
console.log("docs/openapi.json updated");
