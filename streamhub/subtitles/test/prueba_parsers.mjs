import {detectarFormato} from '../js/detector.js';
import {parsearSRT,parsearVTT,parsearASS} from '../js/parsers.js';
const srt='1\n00:00:01,000 --> 00:00:03,000\nHola mundo';
const vtt='WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n<v Naruto>Dattebayo!</v>';
const ass='[Script Info]\nScriptType: v4.00+\n[Events]\nFormat: Layer, Start, End, Style, Name, Text\nDialogue: 0,0:00:01.00,0:00:03.50,Default,Naruto,Hola, mundo';
const assert=(ok,msg)=>{if(!ok)throw new Error('FALLO: '+msg);console.log('ok:',msg);};
assert(detectarFormato(srt)==='srt','detecta SRT');assert(detectarFormato(vtt)==='vtt','detecta VTT');assert(detectarFormato(ass)==='ass','detecta ASS');
assert(parsearSRT(srt)[0].texto==='Hola mundo','lee SRT');assert(parsearVTT(vtt)[0].personaje==='Naruto','lee hablante VTT');
assert(parsearASS(ass)[0].texto==='Hola, mundo','preserva comas ASS');console.log('Todas las pruebas pasaron.');