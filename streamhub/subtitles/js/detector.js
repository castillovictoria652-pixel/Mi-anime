// Detecta el formato por contenido; la extensión solo sirve de respaldo.
export function detectarFormato(texto, nombreArchivo = '') {
  const cabecera = texto.trimStart().slice(0, 1000);
  if (/^WEBVTT/.test(cabecera)) return 'vtt';
  if (/\[Script Info\]/i.test(cabecera)) return /ScriptType:\s*v4\.00\+/i.test(cabecera) ? 'ass' : 'ssa';
  if (/^\d+\s*\r?\n\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/m.test(texto)) return 'srt';
  if (/\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(texto)) return 'srt';
  const ext = nombreArchivo.split('.').pop()?.toLowerCase();
  return ['srt', 'vtt', 'ass', 'ssa'].includes(ext) ? ext : null;
}