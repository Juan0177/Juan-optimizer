/** The card in the chat's own colors and font, where it gives them */
export const STYLES = `
:root{color-scheme:light dark;
--text:var(--color-text-primary,light-dark(#141413,#f3f2ee));
--dim:var(--color-text-secondary,light-dark(#5e5d57,#b7b5ab));
--line:var(--color-border-tertiary,light-dark(#1f1e1d26,#dedcd12b));
--fill:var(--color-background-secondary,light-dark(#f2f1ec,#2b2b29));
--strong:var(--color-background-inverse,light-dark(#141413,#f3f2ee));
--on-strong:var(--color-text-inverse,light-dark(#fff,#141413));
--round:var(--border-radius-md,8px)}
html,body{margin:0;background:transparent}
html{scrollbar-width:none}
body{color:var(--text);font:14px/1.45 var(--font-sans,system-ui,-apple-system,"Segoe UI",sans-serif);-webkit-text-size-adjust:100%}
main{padding:4px 2px 6px}
p,h2,h3,ul{margin:0}
a{color:inherit;text-underline-offset:3px}
button{font:inherit;color:inherit;cursor:pointer}
:focus-visible{outline:2px solid var(--strong);outline-offset:2px}
.name{color:var(--dim)}
.dps{font-size:1rem;line-height:1.25}
.dps strong{font-size:1.75rem;font-weight:600;font-variant-numeric:tabular-nums}
.note,small{color:var(--dim)}
.note{font-size:.86rem}
small{font-size:.86rem;font-weight:400}
.shares{margin:14px 0 0;padding:0;list-style:none}
.shares li{display:grid;grid-template-columns:36px 1fr auto;gap:3px 10px;align-items:center;margin:0 0 10px}
.portrait{grid-row:1/3;width:36px;height:36px;border-radius:var(--round);overflow:hidden;background:var(--fill)}
.portrait img{display:block;width:100%;height:100%}
.g4{background-image:linear-gradient(to bottom right,#595482,#b886ca)}
.g5{background-image:linear-gradient(to bottom right,#695453,#e6ac54)}
.who{font-weight:600}
.share{font-variant-numeric:tabular-nums}
.shares .track{grid-column:2/4}
.track{display:block;height:6px;border-radius:3px;background:var(--fill);overflow:hidden}
.track i{display:block;height:100%;border-radius:3px;background:var(--own,var(--strong));transition:width .3s}
.pyro{--own:#e8503f}.hydro{--own:#4a76f5}.anemo{--own:#3fb897}.electro{--own:#a855c4}.dendro{--own:#87a82c}.cryo{--own:#5f93dd}.geo{--own:#dd9b2d}
.warnings{margin:12px 0;padding:0;list-style:none;color:var(--dim);font-size:.86rem}
details{border-top:1px solid var(--line)}
summary{padding:12px 0;cursor:pointer}
h3{margin:14px 0 6px;font-size:.92rem;font-weight:600}
details h3:first-of-type{margin-top:0}
table{width:100%;border-collapse:collapse;font-size:.92rem}
th{display:none}
td{padding:8px 10px 8px 0;border-top:1px solid var(--line);vertical-align:top}
tr:first-child td{border-top:0}
td:last-child{padding-right:0;text-align:right}
td:last-child::before{content:"Energy Recharge";display:block;color:var(--dim);font-size:.86rem}
td small{display:block}
pre{margin:0 0 8px;padding:10px 12px;border-radius:var(--round);background:var(--fill);white-space:pre-wrap;overflow-wrap:anywhere}
code{font:.86rem/1.5 var(--font-mono,ui-monospace,Menlo,Consolas,monospace)}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0}
.actions>*{display:inline-flex;align-items:center;min-height:44px;box-sizing:border-box;padding:0 16px;border:1px solid var(--line);border-radius:var(--round);background:none;text-decoration:none}
.actions .cta{border-color:transparent;background:var(--strong);color:var(--on-strong)}
.progress{padding:10px 0}
.progress .note{margin:0 0 8px}
.waiting .portrait,.waiting .line{background:var(--fill)}
.waiting .line{display:block;height:12px;border-radius:6px}
@media(max-width:480px){tr{display:grid;grid-template-columns:5.4em 1fr;border-top:1px solid var(--line)}
tr:first-child{border-top:0}td{border:0}td:last-child{grid-column:2;padding-top:0;text-align:left}
td:last-child::before{content:"Energy Recharge ";display:inline}}
@media(pointer:fine){.actions>*{min-height:36px}}
@media(prefers-reduced-motion:reduce){.track i{transition:none}}
`
