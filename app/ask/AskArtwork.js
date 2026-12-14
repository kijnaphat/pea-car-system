// Small original, inline illustrations: no image requests or font downloads.
export function Mark() {
  return <span className="fa-wordmark"><svg aria-hidden="true" viewBox="0 0 38 34"><path fill="#cce939" d="M7 2h17l13 27H22z"/><path fill="#252622" d="M3 28l8-15h9l-8 15z"/></svg>FIZZ <b>AI</b></span>
}
export function Face({user=false}) {
  return <span className={'fa-face'+(user?' human':'')} aria-hidden="true">{user?<svg viewBox="0 0 48 48"><path fill="#9ddcf0" d="M0 0h48v48H0z"/><path fill="#56748e" stroke="#242629" d="M7 48q2-13 14-14l11 1q9 2 12 13"/><path fill="#ffc9a6" stroke="#423630" strokeWidth="1.4" d="M15 18q1-9 15-7l6 9-3 9-6 4v5q-6 2-8-3l1-5q-7-2-5-12Z"/><path fill="#483a39" d="M12 22q-5-5 1-11 1-8 9-6 7-5 11 1 9 0 7 9-1 5-6 6l-3-8q-5 4-14 4l-1 6Z"/><path fill="none" stroke="#423630" strokeWidth="1.3" d="m20 22 2-.3m5 .1 2-.2m-6 5q3 2 5-.5"/></svg>:<svg viewBox="0 0 44 44"><rect x="6" y="10" width="32" height="25" rx="11" fill="#272821"/><rect x="11" y="16" width="22" height="12" rx="6" fill="#fff"/><g fill="#282921"><circle cx="18" cy="22" r="2"/><circle cx="26" cy="22" r="2"/></g></svg>}</span>
}
function Stamp({x,y,angle,fill,children}) {
  const w=102,h=81,points=[]
  for(let i=0;i<10;i++)points.push([i*w/10,0],[(i+.5)*w/10,3])
  for(let i=0;i<8;i++)points.push([w,i*h/8],[w-3,(i+.5)*h/8])
  for(let i=10;i>0;i--)points.push([i*w/10,h],[(i-.5)*w/10,h-3])
  for(let i=8;i>0;i--)points.push([0,i*h/8],[3,(i-.5)*h/8])
  return <g transform={`translate(${x} ${y}) rotate(${angle} 51 41)`} stroke="#292824" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polygon fill={fill} points={points.map(p=>p.join(',')).join(' ')}/>{children}</g>
}
export function StickerSheet() {
  return <svg className="fa-stickers" viewBox="0 0 340 248" aria-hidden="true">
    <g fill="none" strokeLinecap="round" strokeLinejoin="round"><path stroke="#a3dbee" strokeWidth="4" d="M181 18q10-10 18 6t20 9M13 209q9-13 18-2"/><path stroke="#c4de36" strokeWidth="4" d="M301 91q15-13 27 0"/><path stroke="#e7a632" strokeWidth="2" d="m226 63 3-7 4 6 6 3-6 3-3 6-3-7-5-2z"/><path stroke="#4b74bc" strokeWidth="2" d="m29 69 3-8 5 4zm148 107 3-7 3 5 4 2-5 3-2 5-2-5-3-1z"/></g>
    <Stamp x={68} y={12} angle={-12} fill="#f3ceda">
      <path fill="#d27d68" d="m22 50 43-10 16 9-44 14-16-7z"/><path fill="#fff1cd" d="m35 56 44-12 1 9-44 11q-6-3-1-8Z"/><path fill="#68b7b4" d="m20 39 42-12 16 10-43 14-16-7z"/><path fill="#ffeecb" d="m34 46 44-12v10L35 55q-6-3-1-9Z"/><path fill="#ffd04b" d="m20 29 43-12 16 9-44 14-15-5z"/><path fill="#fff5d8" d="m35 35 44-12v8L35 43q-5-4 0-8Z"/>
    </Stamp>
    <Stamp x={204} y={56} angle={13} fill="#e4ec96"><path fill="#fb9c82" d="m28 20 33-3 5 48-34 3z"/><path fill="#fff1d6" d="m33 24 24-2 3 22-25 2z"/><path d="m48 26-9 11 7-1-1 6 9-12-7 1z" fill="#f7cc46"/><path fill="none" strokeWidth="3" d="M61 28q10-5 10 6v14q3 12 8 3V33"/><path fill="#89b5a6" d="m74 24 8-1 1 12-8 1zm2-6 1 6m4-7v6"/><circle cx="44" cy="55" r="2" fill="#292824"/><circle cx="51" cy="54" r="2" fill="#292824"/></Stamp>
    <Stamp x={16} y={105} angle={14} fill="#c5e6e4"><path fill="#f8bc73" d="m12 44 7-8 24-1 9-14 17 1 11 15 10 6-1 13-78 1z"/><path fill="#b2e5ed" d="m49 35 7-10 11 1 8 11z"/><path fill="none" d="m59 27-1 9m-14 4-3 14m23-13 4 1m-56 7h9m60-6 7 1"/><g fill="#383737"><circle cx="27" cy="55" r="8"/><circle cx="75" cy="55" r="8"/></g><g fill="#dcded0"><circle cx="27" cy="55" r="3"/><circle cx="75" cy="55" r="3"/></g><path d="m49 16 3-5m6 4 3-6" fill="none"/></Stamp>
    <Stamp x={186} y={151} angle={-9} fill="#f6d4e1"><path d="m44 29-4-9 9-4" fill="none"/><circle cx="49" cy="16" r="3" fill="#e46d62"/><rect x="28" y="28" width="46" height="30" rx="9" fill="#d0d7cb"/><rect x="34" y="34" width="34" height="14" rx="6" fill="#323432"/><g fill="#dcf477" stroke="none"><circle cx="43" cy="41" r="2.6"/><circle cx="58" cy="41" r="2.6"/></g><path fill="#90bed4" d="M37 58h28l4 13-35 1z"/><path d="m71 53 10-8 4 2m-57 5-8-5-3 2" fill="none"/><path fill="#f4a055" d="m77 18 3-5 1 5 5 2-5 2-1 4-3-5-3-2z"/></Stamp>
    <g transform="translate(110 196) rotate(9)" stroke="#292824" strokeWidth="2.2" strokeLinejoin="round"><path fill="#ffe8ad" d="m0 9 9-8 9 4 11-4 8 5 8-2 4 9 7 6-5 10 1 7-10 2-6 5-10-3-8 2-7-5-9 1-2-9-5-8z"/><path fill="#f0ad53" d="m17 9 8 4 9-4 1 11q9 12-7 13-20 0-14-13z"/><path d="m19 21 2 1m8-1 2-1m-7 6 2 1 2-2" fill="none"/></g>
  </svg>
}
export function Flourish({flower=false}) {
  return <svg className="fa-flourish" viewBox="0 0 80 80" aria-hidden="true"><g fill="none" stroke="#292824" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">{flower?<><path fill="#ffcc46" d="M43 41C10 16 42 0 48 30 53 4 74 18 56 37 83 28 85 53 56 50 79 68 54 82 46 56 42 80 22 69 36 51 9 57 8 34 34 40Z"/><circle cx="46" cy="44" r="5" fill="#f8a55f"/></>:<><path strokeWidth="4.4" d="M6 41q12-20 25 1t25 3 18 2"/><path stroke="#e67669" d="M33 24q6-13 14-5"/><path stroke="#6192bd" d="m63 23 4-6"/></>}<path strokeWidth="1.7" d="m9 18 2-5 3 5 3 2-4 1-2 5-2-5-4-2Z"/></g></svg>
}
