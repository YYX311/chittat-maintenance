import {readFile, writeFile} from "node:fs/promises";
// Embed the exact offline sources for both Next.js and Cloudflare Workers.
const sources = {};
for(const file of ["__init__.py","run.py","requirements.txt","mcda.py"]){
  const source = await readFile("analysis/"+file,"utf8").catch(e=>{if(e.code!=="ENOENT") throw e});
  if(source!=null) sources[file]=source;
}
await writeFile("lib/v1/analysis-sources.json",JSON.stringify(sources,null,2)+"\n");
