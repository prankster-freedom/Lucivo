// 比較画像: node compare.cjs <outdir>  （galley 下の before / after を左右に並べる）
const path=require('path'),fs=require('fs');const {chromium}=require(path.join(process.cwd(),'node_modules','playwright'));
const G=path.join(process.cwd(),'work/dtp_review/galley');const OUT=process.argv[2];fs.mkdirSync(OUT,{recursive:true});
const B='minimalism-before',A='minimalism-after-light-1440',D='minimalism-after-dark-1440';
const sets=[
 ['1-表紙',[['改善前',B+'/00-cover.png'],['改善後 Light',A+'/00-cover.png'],['改善後 Dark',D+'/00-cover.png']]],
 ['2-要点カード3個',[['改善前',B+'/04.png'],['改善後 Light',A+'/04.png'],['改善後 Dark',D+'/04.png']]],
 ['3-KPI4個と高速モード',[['高速モード（素の Markdown）','fast-mode-05.png'],['改善前',B+'/05.png'],['改善後',A+'/05.png']]],
 ['4-手順（横・縦）',[['改善前 横',B+'/07.png'],['改善後 横',A+'/07.png'],['改善後 縦',A+'/08.png']]],
 ['5-ステートメントと図版',[['改善前',B+'/09.png'],['改善後',A+'/09.png'],['改善後 解説＋図版',A+'/10.png']]],
 ['6-派生（時系列・比較・用語集）',[['改善後 時系列',A+'/20.png'],['改善後 比較',A+'/21.png'],['改善後 用語集',A+'/22.png']]],
 ['7-幅900と430',[['幅900 表紙','minimalism-after-light-900/00-cover.png'],['幅430 表紙','minimalism-after-light-430/00-cover.png'],['幅430 KPI','minimalism-after-light-430/05.png']]]
];
(async()=>{const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});const p=await b.newPage({viewport:{width:2400,height:100}});
for(const [name,items] of sets){const html='<body style="margin:0;padding:16px;background:#3f3f46;font-family:sans-serif"><div style="color:#fff;font-size:26px;margin-bottom:10px">'+name+'</div><div style="display:grid;grid-template-columns:repeat('+items.length+',1fr);gap:14px;align-items:start">'+items.map(([l,f])=>'<figure style="margin:0"><figcaption style="color:#e4e4e7;font-size:20px;margin-bottom:6px">'+l+'</figcaption><img style="width:100%;display:block" src="data:image/png;base64,'+fs.readFileSync(path.join(G,f)).toString('base64')+'"></figure>').join('')+'</div></body>';
await p.setContent(html);await p.waitForTimeout(300);await p.screenshot({path:path.join(OUT,name+'.png'),fullPage:true});}
await b.close()})();
