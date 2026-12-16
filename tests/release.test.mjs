import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildRelease, prepareBranch, releaseFiles, validateFiles } from '../scripts/release.mjs';
import { serveRelease } from '../scripts/serve-release.mjs';

test('reviewed release is complete, immutable, case-sensitive and preserves publishing history', async () => {
    const owned = await fs.mkdtemp(path.join(os.tmpdir(), 'developer-os-release-test-'));
    assert.ok(owned.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(owned).startsWith('developer-os-release-test-'));
    const repo = path.join(owned, 'fixture'), sourceRoot = fileURLToPath(new URL('../', import.meta.url));
    const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['pipe','pipe','pipe'] }).trim();
    const commit = () => git('-c','user.name=Release fixture','-c','user.email=fixture@users.noreply.github.com','commit','-qm','fixture source');
    // commit-tree reads repository identity rather than the test command's -c.
    const previousName=process.env.GIT_AUTHOR_NAME,previousEmail=process.env.GIT_AUTHOR_EMAIL,previousCommitter=process.env.GIT_COMMITTER_NAME,previousCommitterEmail=process.env.GIT_COMMITTER_EMAIL;
    Object.assign(process.env,{GIT_AUTHOR_NAME:'Release fixture',GIT_AUTHOR_EMAIL:'fixture@users.noreply.github.com',GIT_COMMITTER_NAME:'Release fixture',GIT_COMMITTER_EMAIL:'fixture@users.noreply.github.com'});
    try {
        await fs.mkdir(repo);git('init','--initial-branch=main','--quiet');
        const allowlist=JSON.parse(await fs.readFile(path.join(sourceRoot,'scripts/production-files.json'),'utf8'));
        for(const file of [...allowlist,'scripts/production-files.json','scripts/bundle-mobile.mjs','package.json']){const dest=path.join(repo,file);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.copyFile(path.join(sourceRoot,file),dest);}
        git('add','.');commit();const source=git('rev-parse','HEAD'),out=path.join(owned,'release-1');
        const built=await buildRelease(repo,source,out);assert.equal(built.files,allowlist.length+1);
        const server=await serveRelease(out),url=`http://127.0.0.1:${server.address().port}`;
        try {
            assert.equal((await fetch(url+'/')).status,200);assert.equal((await fetch(url+'/developer-os/index.html')).status,200);
            assert.equal((await fetch(url+'/assets/models/space-odyssey/skywhale.glb')).status,404);
            assert.equal((await fetch(url+'/tests/projects.html')).status,404);
            assert.equal((await fetch(url+'/playground.html')).status,404);
            assert.equal((await fetch(url+'/developer-os/mobile-playground.html')).status,200);
            assert.equal((await fetch(url+'/vendor/three/r187/LICENSE')).status,200);
        }finally{await new Promise(resolve=>server.close(resolve));}
        const files=await releaseFiles(repo,source);assert.equal(files.has('tests/projects.js'),false);assert.equal(files.has('AGENTS.md'),false);
        const mobile=files.get('js/mobile/main.js').toString();
        assert.match(mobile,/import\("\.\.\/apps\/projects\/CreatureShowcase\.js"\)/);
        assert.doesNotMatch(mobile,/from["']\.\/network\.js|GLTFLoader|\.glb/);
        assert.equal(files.has('package.json'),false);
        assert.doesNotMatch(files.get('js/main.js').toString(),/windowPreview\.js|pointCloudWindow\.js|const localPreview/);
        assert.match(await fs.readFile(path.join(repo,'js/main.js'),'utf8'),/const localPreview/);
        for(const file of ['playground.html','extra/mobile-playground.html','css/other-playground.css'])
            assert.throws(()=>validateFiles(new Map(files).set(file,Buffer.from(''))),/unsafe/);
        assert.throws(()=>validateFiles(new Map(files).set('mobile-playground.html',Buffer.from(''))),/noindex/);
        const incomplete=new Map(files);incomplete.delete('js/mobile/DetailScroll.js');
        assert.throws(()=>validateFiles(incomplete),/case-mismatched/);
        const missingEntry=new Map(files);missingEntry.delete('js/mobile/entry.js');
        assert.throws(()=>validateFiles(missingEntry),/index\.html -> \.\/js\/mobile\/entry\.js/);
        const caseMismatch=new Map(files);caseMismatch.set('js/local/pointcloudrenderer.js',caseMismatch.get('js/local/PointCloudRenderer.js'));caseMismatch.delete('js/local/PointCloudRenderer.js');
        assert.throws(()=>validateFiles(caseMismatch),/case-mismatched/);
        const missing=new Map(files);missing.delete('vendor/three/r187/LICENSE');assert.throws(()=>validateFiles(missing),/Missing required/);
        const model=new Map(files);model.set('assets/models/space-odyssey/Skywhale.glb',Buffer.from('changed'));assert.throws(()=>validateFiles(model),/Model hash changed/);
        await assert.rejects(buildRelease(repo,source,path.join(repo,'unsafe')),/outside/);
        await assert.rejects(buildRelease(repo,source,out),/EEXIST/);
        await fs.writeFile(path.join(out,'extra.txt'),'unreviewed');await assert.rejects(prepareBranch(repo,out),/missing\/extra/);await fs.unlink(path.join(out,'extra.txt'));
        const first=await prepareBranch(repo,out);assert.equal(first.parent,null);assert.equal(git('rev-parse','HEAD'),source);assert.equal(git('symbolic-ref','HEAD'),'refs/heads/main');assert.equal(git('status','--porcelain'),'');
        assert.equal(git('rev-list','--parents','-n','1','gh-pages').split(' ').length,1);
        assert.equal(JSON.parse(git('show','gh-pages:RELEASE.json')).sourceCommit,source);
        await fs.appendFile(path.join(repo,'index.html'),'\n<!-- reviewed next release -->\n');git('add','index.html');commit();
        const nextSource=git('rev-parse','HEAD'),nextOut=path.join(owned,'release-2');await buildRelease(repo,nextSource,nextOut);
        const next=await prepareBranch(repo,nextOut);assert.equal(next.parent,first.commit);assert.equal(git('rev-parse','gh-pages^'),first.commit);assert.equal(git('show','gh-pages:CNAME'),'erenguneri.com');
        await fs.appendFile(path.join(nextOut,'index.html'),'tampered');await assert.rejects(prepareBranch(repo,nextOut),/bytes changed/);
        await fs.writeFile(path.join(nextOut,'index.html'),(await releaseFiles(repo,nextSource)).get('index.html'));
        const ahead=execFileSync('git',['commit-tree',git('rev-parse','gh-pages^{tree}'),'-p',next.commit],{cwd:repo,input:'simulated remote successor\n',encoding:'utf8'}).trim();
        git('update-ref','refs/remotes/origin/gh-pages',ahead);await assert.rejects(prepareBranch(repo,nextOut));assert.equal(git('rev-parse','gh-pages'),next.commit);
    } finally {
        for(const [key,value] of Object.entries({GIT_AUTHOR_NAME:previousName,GIT_AUTHOR_EMAIL:previousEmail,GIT_COMMITTER_NAME:previousCommitter,GIT_COMMITTER_EMAIL:previousCommitterEmail}))if(value===undefined)delete process.env[key];else process.env[key]=value;
        await fs.rm(owned,{recursive:true,force:true});
    }
});
