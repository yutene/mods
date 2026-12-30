// Keep file:// previews usable while serving directory URLs on GitHub Pages.
if (location.protocol === 'https:' || location.protocol === 'http:') {
  const clean = url => {
    url.pathname = url.pathname.replace(/\/index\.html$/, '/');
    return url.href;
  };
  if (location.pathname.endsWith('/index.html')) {
    history.replaceState(history.state, '', clean(new URL(location.href)));
  }
  for (const link of document.querySelectorAll('a[href]')) {
    if (link.origin === location.origin && link.pathname.endsWith('/index.html')) {
      link.href = clean(new URL(link.href));
    }
  }
}

const root=document.documentElement;
const language=document.getElementById('language');
const theme=document.getElementById('theme');
function render(lang,light){
  root.lang=lang;
  root.classList.toggle('light',light);
  language.textContent=lang==='ja'?'EN':'日本語';
  theme.setAttribute('aria-pressed',String(light));
  try{localStorage.setItem('yute-lang',lang); localStorage.setItem('yute-light',String(light))}catch{}
}
let lang=navigator.language.startsWith('ja')?'ja':'en',light=false;
try{lang=localStorage.getItem('yute-lang')||lang;light=localStorage.getItem('yute-light')==='true'}catch{}
render(lang,light);
language.onclick=()=>render(root.lang==='ja'?'en':'ja',root.classList.contains('light'));
theme.onclick=()=>render(root.lang,!root.classList.contains('light'));

