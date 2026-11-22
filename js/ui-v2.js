/* Mi Anime v2 — navegación adaptable y filas horizontales. */
(()=>{'use strict';
const topbar=document.querySelector('.topbar'),toggle=document.getElementById('menuToggle'),nav=document.getElementById('mainNav');
const onScroll=()=>topbar?.classList.toggle('scrolled',window.scrollY>24);
window.addEventListener('scroll',onScroll,{passive:true});onScroll();
const sidebar=document.getElementById('appSidebar');
const setNav=open=>{nav?.classList.toggle('open',open);sidebar?.classList.toggle('open',open);toggle?.setAttribute('aria-expanded',String(open));if(toggle)toggle.textContent=open?'✕':'☰';};
toggle?.addEventListener('click',e=>{e.stopPropagation();setNav(!nav.classList.contains('open'));});
nav?.addEventListener('click',e=>{if(e.target.closest('.nav-item'))setNav(false);});
document.addEventListener('click',e=>{if(nav?.classList.contains('open')&&!e.target.closest('#mainNav,#menuToggle'))setNav(false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape')setNav(false);});
document.addEventListener('wheel',e=>{const row=e.target.closest?.('.poster-row,.netflix-row');if(row&&Math.abs(e.deltaY)>Math.abs(e.deltaX)&&row.scrollWidth>row.clientWidth){row.scrollLeft+=e.deltaY;e.preventDefault();}},{passive:false});
})();