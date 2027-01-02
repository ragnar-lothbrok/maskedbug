// The default look: a field notebook. Every colour and font is a variable, set once for light and once for dark.
const dark = '--bg:#262119;--card:#312a20;--fg:#f0e7d4;--soft:#c3b69f;--line:#94866a;--rule:#473e2f;--fill:#1d1913;--accent:#a3c98f;--on:#17230f;--bad:#f09a88;--tape:#c9ab62;--tape-fg:#2b210a;--tag:#c9ab77;--tag-fg:#241c10;color-scheme:dark';
export default `
:host{all:initial}
*{box-sizing:border-box}
:host{--bg:#fbf6e9;--card:#fffdf5;--fg:#2f2b26;--soft:#5d554a;--line:#8b8067;--rule:#e2d7bd;--fill:#f1e8d2;--accent:#2f5d3a;--on:#fffdf5;--bad:#9f2f20;--tape:#f0dca4;--tape-fg:#3d300f;--tag:#dcc194;--tag-fg:#2b241a;--serif:"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif;--type:"American Typewriter","Courier New",Courier,monospace;color-scheme:light}
@media (prefers-color-scheme:dark){:host(:not([data-theme=light])){${dark}}}
:host([data-theme=dark]){${dark}}
button,input,textarea,select,dialog,.launch{font:16px/1.45 var(--serif);color:var(--fg)}
button,select{min-height:40px;padding:6px 14px;border:1.5px solid var(--line);border-radius:3px;background:var(--card);cursor:pointer}
button:hover{background:var(--fill)}
button:disabled{opacity:.55;cursor:default}
button[aria-pressed=true],.primary{background:var(--accent);border-color:var(--accent);color:var(--on)}
.primary{font-weight:700}
button.primary:hover,button[aria-pressed=true]:hover{background:var(--accent);filter:brightness(1.1)}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.launch{position:fixed;z-index:2147483647;bottom:max(18px,env(safe-area-inset-bottom));right:18px;min-height:46px;padding:9px 20px 9px 38px;border:1.5px solid var(--tag-fg);border-radius:20px 3px 3px 20px;background:var(--tag);color:var(--tag-fg);font-weight:700;box-shadow:0 3px 10px #0004}
button.launch:hover{background:var(--tag);filter:brightness(1.06)}
.launch:before{content:"";position:absolute;left:15px;top:calc(50% - 6px);width:12px;height:12px;border:1.5px solid var(--tag-fg);border-radius:50%;background:var(--card)}
.launch:focus-visible{outline-color:var(--fg);box-shadow:0 0 0 2px var(--bg)}
:host([data-position=bottom-left]) .launch{right:auto;left:18px}
dialog{width:min(720px,100vw);max-width:none;max-height:min(92dvh,920px);padding:0;border:1.5px solid var(--tag-fg);border-radius:4px;background:var(--bg);overflow:auto;overscroll-behavior:contain}
dialog::backdrop{background:#140f08a6}
header{position:sticky;top:0;z-index:1;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 22px 10px 48px;background:var(--tag);border-bottom:1.5px solid var(--tag-fg)}
header h2{color:var(--tag-fg)}
header :focus-visible{outline-color:var(--tag-fg)}
main{position:relative;padding:20px 22px 22px 48px;display:grid;gap:22px;grid-template-columns:minmax(0,1fr)}
main:before{content:"";position:absolute;top:0;bottom:0;left:22px;border-left:2px dashed var(--line);opacity:.6}
h2,h3,p,ul{margin:0;padding:0}
h2{font-size:23px;line-height:1.2}h3{font-size:19px;line-height:1.25}
label{display:grid;gap:5px;font-size:17px;font-weight:700}
input,textarea{width:100%;padding:8px 12px;border:1.5px solid var(--line);border-radius:3px;background:var(--card);font-weight:400;font-size:17px}
textarea{resize:vertical;min-height:84px}
textarea:not(.out){padding:0 12px;line-height:30px;min-height:122px;background:repeating-linear-gradient(var(--card) 0 29px,var(--rule) 29px 30px) local}
.out{font:13px/1.55 ui-monospace,Menlo,Consolas,monospace;min-height:190px;background:var(--fill)}
.hint{color:var(--soft);font-size:15px;line-height:1.45}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.end{justify-content:flex-end}
.between{justify-content:space-between}
section{display:grid;gap:10px;grid-template-columns:minmax(0,1fr)}
ul{list-style:none;border:1.5px solid var(--line);border-radius:3px;background:var(--card);overflow:auto;max-height:310px}
li{display:flex;gap:10px;justify-content:space-between;align-items:flex-start;padding:7px 7px 7px 12px;border-top:1px solid var(--rule)}
li:first-child{border-top:0}
li>span{font:13px/1.6 var(--type);white-space:pre-wrap;overflow-wrap:anywhere;padding-top:5px;min-width:0}
li button{flex:none;min-height:32px;padding:2px 11px;font-size:14px}
.tape{display:inline-block;padding:0 6px;background:var(--tape);color:var(--tape-fg);font-weight:600;line-height:1.35;transform:rotate(-1deg);clip-path:polygon(0 12%,3px 0,6px 10%,100% 0,calc(100% - 3px) 30%,100% 60%,calc(100% - 3px) 100%,4px 94%,0 100%,3px 55%)}
.shots{display:flex;flex-wrap:wrap;gap:16px}
.shots div{display:grid;gap:6px;padding:7px;background:var(--card);border:1.5px solid var(--line);border-top:9px solid var(--tape)}
.shots canvas{width:160px;height:100px;object-fit:contain;background:var(--fill)}
.found{border-top:8px solid var(--tape);background:var(--card);padding:8px 12px;font-size:16px}
dialog.drop{outline:5px dashed var(--accent);outline-offset:-9px}
.editor{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
.stage-wrap{background:var(--fill);border:1.5px solid var(--line);border-radius:3px;padding:6px;text-align:center}
.stage{display:block;margin:auto;max-width:100%;max-height:55dvh;touch-action:none;cursor:crosshair}
.status{min-height:1.5em;font-size:16px;font-weight:700;color:var(--accent)}
.status.bad{color:var(--bad)}
.sr{position:absolute;top:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
[hidden],:host([hidden]){display:none!important}
@media (max-width:640px){dialog{width:100vw;height:100dvh;max-height:none;margin:0;border:0;border-radius:0}main,header{padding-left:28px;padding-right:14px}main:before{left:11px}li button{min-height:40px}}
@media (forced-colors:active){.tape{outline:1px solid}}
`;
