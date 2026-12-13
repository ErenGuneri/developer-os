// Read-only heuristic audit. Output contains locations/counts, never matched values.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const git = args => execFileSync('git', args, { maxBuffer: 64 * 1024 * 1024 });
const objects = git(['rev-list', '--objects', '--all']).toString().trim().split('\n').map(line => ({ oid: line.slice(0,40), path: line.slice(41) }));
const sizes = execFileSync('git', ['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], { input: objects.map(o=>o.oid).join('\n')+'\n', maxBuffer: 8*1024*1024 }).toString().trim().split('\n');
const blobs = sizes.flatMap(line => { const [oid,type,size]=line.split(' ');return type==='blob'?[{oid,size:Number(size),path:objects.find(o=>o.oid===oid).path}]:[]; });
const bytes = execFileSync('git', ['cat-file', '--batch'], { input: blobs.map(b=>b.oid).join('\n')+'\n', maxBuffer: 128*1024*1024 });
const rules = [
    ['private-key', /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----/g],
    ['provider-token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{35,}|(?:AKIA|ASIA)[A-Z0-9]{16}|sk-(?:proj-)?[A-Za-z0-9_-]{25,}|xox[baprs]-[A-Za-z0-9-]{20,}|AIza[A-Za-z0-9_-]{35})\b/g],
    ['assigned-secret', /(?:api[_-]?key|secret|access[_-]?token|password|passwd)\s*[:=]\s*['"]([^'"\r\n]{8,})['"]/gi],
    ['credential-url', /https?:\/\/[^\s/@:'"]+:[^\s/@'"\r\n]+@/gi],
    ['local-user-path', /(?<![A-Za-z0-9])(?:[A-Za-z]:[\\/]+(?:Users|home)[\\/]+|\/(?:Users|home)\/)/g],
    ['embedded-email', /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi]
];
const findings=[];
function scan(text, location) {
    for(const [rule, regex] of rules){regex.lastIndex=0;for(const match of text.matchAll(regex))findings.push({...location,rule,line:text.slice(0,match.index).split('\n').length});}
}
let offset=0;
for(const blob of blobs){
    const nl=bytes.indexOf(10,offset),[oid,,length]=bytes.subarray(offset,nl).toString().split(' '),size=Number(length),data=bytes.subarray(nl+1,nl+1+size);offset=nl+size+2;
    const digest=createHash('sha1').update(Buffer.from(`blob ${data.length}\0`)).update(data).digest('hex');
    if(oid!==blob.oid||digest!==oid)throw Error('Invalid blob framing; audit stopped.');
    const text=blob.path.endsWith('.glb')?data.subarray(20,20+data.readUInt32LE(12)).toString():data.toString('utf8');
    scan(text,{path:blob.path,blob:oid});
}
const messages=git(['log','--all','--format=%H%x00%B']).toString();scan(messages,{path:'[commit messages]'});
const identities=git(['log','--all','--format=%ae%x00%ce']).toString().trim().split('\n');
const emails=[...new Set(identities.join('\n').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)??[])];
const personal=emails.filter(email=>!email.endsWith('@users.noreply.github.com'));
const report={sourceCommit:git(['rev-parse','HEAD']).toString().trim(),reachableCommits:Number(git(['rev-list','--all','--count']).toString()),uniqueBlobs:blobs.length,
    totalBlobBytes:blobs.reduce((n,b)=>n+b.size,0),findings,
    identityReview:{uniqueEmails:emails.length,nonNoreplyEmails:personal.length,commitsWithNonNoreplyEmail:identities.filter(line=>personal.some(email=>line.includes(email))).length},
    artifactPaths:[...new Set(objects.filter(o=>/(^|\/)(\.env|\.aws|\.ssh|node_modules|\.browser|credentials)|\.(pem|p12|key|pfx|exe|zip|png|jpe?g)$/i.test(o.path)).map(o=>o.path))],
    limitation:'Heuristic scan plus manual review required; not proof of absence of all secrets. Reachable local refs only; no history rewrite performed.'};
console.log(JSON.stringify(report,null,2));
