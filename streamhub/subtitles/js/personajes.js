// mapa = { default: {...}, "NombrePersonaje": {...}, "NombreEstiloASS": {...} }
export function aplicarPersonajes(cues,mapa={}) {
  const base=mapa.default||{};
  return cues.map(cue=>{
    const nombreEstilo=cue.estiloNombre??(typeof cue.estilo==='string'?cue.estilo:null);
    return {...cue,estiloNombre:nombreEstilo,estilo:{...base,...(nombreEstilo?mapa[nombreEstilo]||{}:{}),...(cue.personaje?mapa[cue.personaje]||{}:{})}};
  });
}