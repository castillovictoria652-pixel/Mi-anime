/* Open Google in a separate tab: Google blocks embedding its full search page in third-party sites. */
const googleSearch=document.getElementById('googleTitleSearch');
if(googleSearch){
 googleSearch.addEventListener('click',()=>{
  const input=document.getElementById('metadataSearch');
  const term=String(input?.value||'').trim();
  if(!term){input?.focus();const status=document.getElementById('metadataStatus');if(status)status.textContent='Escribe primero el título que deseas buscar.';return;}
  const query=term+' anime temporadas episodios';
  window.open('https://www.google.com/search?q='+encodeURIComponent(query),'_blank','noopener,noreferrer');
 });
}

const contentGoogle=document.getElementById('contentGoogleSearch');
contentGoogle?.addEventListener('click',()=>{
 const term=String(document.getElementById('contentName')?.value||'').trim();
 if(!term){document.getElementById('contentName')?.focus();return;}
 window.open('https://www.google.com/search?q='+encodeURIComponent(term+' anime temporadas episodios'),'_blank','noopener,noreferrer');
});
const contentEpisodes=document.getElementById('contentSearchEpisodes');
contentEpisodes?.addEventListener('click',()=>{
 const term=String(document.getElementById('contentName')?.value||'').trim();
 if(term.length<2){document.getElementById('contentName')?.focus();return;}
 document.getElementById('contentFormModal')?.classList.remove('open');
 document.getElementById('adminModal')?.classList.add('open');
 document.querySelector('[data-admin-tab="discovery"]')?.click();
 const search=document.getElementById('metadataSearch');
 if(search){search.value=term;document.getElementById('providerSearchButton')?.click();}
});
