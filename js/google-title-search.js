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
