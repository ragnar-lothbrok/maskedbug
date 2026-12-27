export default `
:host{all:initial}
*{box-sizing:border-box}
:host{--bg:#fff;--fg:#1b1d22;--soft:#5a606c;--line:#c9cdd6;--fill:#f3f4f7;--accent:#0b57d0;--on:#fff;--bad:#b3261e;color-scheme:light}
@media (prefers-color-scheme:dark){:host(:not([data-theme=light])){--bg:#1d2026;--fg:#eceef2;--soft:#b0b6c2;--line:#4a505c;--fill:#292d35;--accent:#a8c7fa;--on:#0b2350;--bad:#ffb4ab;color-scheme:dark}}
:host([data-theme=dark]){--bg:#1d2026;--fg:#eceef2;--soft:#b0b6c2;--line:#4a505c;--fill:#292d35;--accent:#a8c7fa;--on:#0b2350;--bad:#ffb4ab;color-scheme:dark}
button,input,textarea,select,dialog,.launch{font:15px/1.45 system-ui,sans-serif;color:var(--fg)}
button,select{min-height:40px;padding:7px 13px;border:1px solid var(--line);border-radius:8px;background:var(--bg);cursor:pointer}
button:hover{background:var(--fill)}
button:disabled{opacity:.5;cursor:default}
button[aria-pressed=true],.primary,.launch{background:var(--accent);border-color:var(--accent);color:var(--on)}
button.primary:hover,button.launch:hover,button[aria-pressed=true]:hover{background:var(--accent);filter:brightness(1.1)}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.launch{position:fixed;z-index:2147483647;bottom:max(18px,env(safe-area-inset-bottom));right:18px;border-radius:99px;padding:9px 18px;box-shadow:0 3px 14px #0005}
:host([data-position=bottom-left]) .launch{right:auto;left:18px}
dialog{width:min(680px,100vw);max-width:none;max-height:min(92dvh,900px);padding:0;border:1px solid var(--line);border-radius:14px;background:var(--bg);overflow:auto;overscroll-behavior:contain}
dialog::backdrop{background:#0008}
header{position:sticky;top:0;z-index:1;display:flex;justify-content:space-between;align-items:center;padding:14px 20px;background:var(--bg);border-bottom:1px solid var(--line)}
main{padding:16px 20px 20px;display:grid;gap:18px;grid-template-columns:minmax(0,1fr)}
h2,h3,p,ul{margin:0;padding:0}
h2{font-size:19px}h3{font-size:16px}
label{display:grid;gap:5px;font-weight:600}
input,textarea{width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:8px;background:var(--bg);font-weight:400;font-size:16px}
textarea{resize:vertical;min-height:84px}
.out{font:12.5px/1.5 ui-monospace,monospace;min-height:190px;background:var(--fill)}
.hint{color:var(--soft);font-size:14px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.end{justify-content:flex-end}
.between{justify-content:space-between}
section{display:grid;gap:10px;grid-template-columns:minmax(0,1fr)}
ul{list-style:none;border:1px solid var(--line);border-radius:10px;overflow:auto;max-height:300px}
li{display:flex;gap:10px;justify-content:space-between;align-items:flex-start;padding:7px 7px 7px 12px;border-top:1px solid var(--line)}
li:first-child{border-top:0}
li span{font:12.5px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;padding-top:5px;min-width:0}
li button{flex:none;min-height:30px;padding:3px 10px;font-size:13px}
.shots{display:flex;flex-wrap:wrap;gap:12px}
.shots div{display:grid;gap:6px}
.shots canvas{width:160px;height:100px;object-fit:contain;background:var(--fill);border:1px solid var(--line);border-radius:8px}
.editor{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
.stage-wrap{background:var(--fill);border:1px solid var(--line);border-radius:8px;padding:6px;text-align:center}
.stage{display:block;margin:auto;max-width:100%;max-height:55dvh;touch-action:none;cursor:crosshair}
.status{min-height:1.4em;font-size:14px}
.status.bad{color:var(--bad)}
.sr{position:absolute;top:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
[hidden],:host([hidden]){display:none!important}
@media (max-width:640px){dialog{width:100vw;height:100dvh;max-height:none;margin:0;border:0;border-radius:0}main,header{padding-left:16px;padding-right:16px}}
`;
