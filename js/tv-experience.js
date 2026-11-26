(function(){
  'use strict';
  const largeScreen=()=>window.matchMedia('(min-width: 1100px)').matches;
  function clearRow(row,except){row?.querySelectorAll('.anime-card.tv-expanded').forEach(card=>{if(card!==except)card.classList.remove('tv-expanded');});}
  function focusCard(card){if(!card||!largeScreen())return;const row=card.closest('.poster-row,.netflix-row');clearRow(row,card);card.classList.add('tv-expanded');card.focus({preventScroll:true});card.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'});}
  document.addEventListener('focusin',event=>{const card=event.target.closest?.('.anime-card');if(card&&largeScreen()){clearRow(card.closest('.poster-row,.netflix-row'),card);card.classList.add('tv-expanded');}});
  document.addEventListener('focusout',event=>{const card=event.target.closest?.('.anime-card');if(card&&!card.contains(event.relatedTarget))card.classList.remove('tv-expanded');});
  document.addEventListener('pointerover',event=>{const card=event.target.closest?.('.anime-card');if(card&&largeScreen()){clearRow(card.closest('.poster-row,.netflix-row'),card);card.classList.add('tv-expanded');}});
  document.addEventListener('pointerout',event=>{const card=event.target.closest?.('.anime-card');if(card&&!card.contains(event.relatedTarget)&&document.activeElement!==card&&!card.contains(document.activeElement))card.classList.remove('tv-expanded');});
  document.addEventListener('keydown',event=>{
    if(!largeScreen())return;
    const card=event.target.closest?.('.anime-card');if(!card)return;
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
      const row=card.closest('.poster-row,.netflix-row');if(!row)return;
      const cards=[...row.querySelectorAll('.anime-card')];const next=cards[cards.indexOf(card)+(event.key==='ArrowRight'?1:-1)];
      if(next){event.preventDefault();focusCard(next);}
    }else if(event.key==='ArrowUp'||event.key==='ArrowDown'){
      const currentRow=card.closest('.poster-row,.netflix-row');const rows=[...document.querySelectorAll('.poster-row,.netflix-row')];const index=rows.indexOf(currentRow);const targetRow=rows[index+(event.key==='ArrowUp'?-1:1)];if(!targetRow)return;
      const cards=[...targetRow.querySelectorAll('.anime-card')];if(!cards.length)return;
      const current=[...currentRow.querySelectorAll('.anime-card')];const position=Math.max(0,current.indexOf(card));event.preventDefault();focusCard(cards[Math.min(position,cards.length-1)]);
    }
  });
  window.addEventListener('resize',()=>{if(!largeScreen())document.querySelectorAll('.anime-card.tv-expanded').forEach(card=>card.classList.remove('tv-expanded'));});
})();