// 高速モードで visual-sample.md の KPI 章付近を撮る: node fast.cjs out.png
const path=require('path'),fs=require('fs');const REPO=process.cwd();
const {chromium}=require(path.join(REPO,'node_modules','playwright'));
(async()=>{const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});const p=await b.newPage({viewport:{width:1440,height:1000}});
await p.goto('file://'+path.join(REPO,'public','ja','index.html'));await p.waitForFunction(()=>typeof renderApp==='function');
const md=fs.readFileSync(path.join(REPO,'public','samples','visual-sample.md'),'utf8');
await p.evaluate(t=>{document.getElementById('markdown-editor').value=t;lastLoadedMarkdown=t;renderApp();},md);
await p.click('[data-view-mode="canvas"]').catch(()=>{});await p.waitForTimeout(1500);
const h=p.locator('h2',{hasText:'4列カード'}).first();await h.evaluate(e=>e.scrollIntoView({block:'start'}));await p.waitForTimeout(500);
const box=await h.boundingBox();await p.screenshot({path:process.argv[2],clip:{x:box.x-40,y:box.y-20,width:Math.min(1000,1440-box.x+20),height:620}});await b.close()})();
