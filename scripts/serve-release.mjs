import http from 'node:http';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function serveRelease(directory, port = 0) {
    const root=path.resolve(directory),manifest=JSON.parse(await fs.readFile(path.join(root,'RELEASE.json'),'utf8'));
    const files=new Set([...manifest.files.map(f=>f.path),'RELEASE.json']);
    const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.glb':'model/gltf-binary','.md':'text/markdown; charset=utf-8'};
    const server=http.createServer(async(req,res)=>{
        try {
            if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
            let name=decodeURIComponent(new URL(req.url,'http://localhost').pathname.replace(/^\/developer-os(?=\/)/,''));
            if(name.endsWith('/'))name+='index.html';name=name.slice(1);
            if(!files.has(name)||name.includes('..')||name.includes('\\'))throw Error();
            const target=path.join(root,name);if((await fs.lstat(target)).isSymbolicLink())throw Error();
            const bytes=await fs.readFile(target);res.setHeader('Content-Type',types[path.extname(name)]??'text/plain; charset=utf-8');
            res.setHeader('Cache-Control','no-store');res.setHeader('Content-Length',bytes.length);res.end(req.method==='HEAD'?undefined:bytes);
        }catch{res.writeHead(404);res.end();}
    });
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
    return server;
}
if(typeof process!=='undefined'&&process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    try {
        if(!process.argv[2])throw Error('Usage: node scripts/serve-release.mjs REVIEWED_RELEASE_DIRECTORY');
        const server=await serveRelease(process.argv[2]);const base=`http://127.0.0.1:${server.address().port}`;
        console.log(`Release ${base}/\nNested-path check ${base}/developer-os/\nCtrl+C stops this local-only static server.`);
    }catch(error){console.error(error.message);process.exitCode=1;}
}
