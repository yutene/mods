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
