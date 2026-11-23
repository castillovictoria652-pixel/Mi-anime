import { createClient } from './supabase-loader.js';
import { initCatalogDiscovery } from './catalog-discovery.js';

const SUPABASE_URL='https://decgateulvuuxofksmii.supabase.co';
const SUPABASE_KEY='sb_publishable_uoeZPmJbAQeDh-lrS27F0g_ZqE8HfWk';
const ADMIN_EMAIL='castillovictoria652@gmail.com';
const supabase=createClient(SUPABASE_URL,SUPABASE_KEY);
const $=id=>document.getElementById(id);
const state={user:null,guest:false,admin:false};
const show=(id,visible)=>$(id)?.classList.toggle('hidden',!visible);
const message=(value)=>{const node=$('loginError');if(node)node.textContent=value||'';};
function authMode(mode='login'){
 const register=mode==='register';
 $('authHeading').textContent=register?'Crear cuenta':'Iniciar sesión';
 $('authSubtitle').textContent=register?'Regístrate para usar Mi Anime.':'Entra para continuar en Mi Anime.';
 $('authSubmit').textContent=register?'Crear cuenta':'Iniciar sesión';
 $('authSwitchText').textContent=register?'¿Ya tienes cuenta?':'¿No tienes cuenta?';
 $('authSwitch').textContent=register?'Iniciar sesión':'Crear cuenta';
 show('forgotPassword',!register);
 $('authForm').dataset.mode=mode;
 $('authPassword').autocomplete=register?'new-password':'current-password';
 message('');
}
function applySession(user,guest=false){
 state.user=user||null;state.guest=!!guest;state.admin=!!user&&String(user.email||'').toLowerCase()===ADMIN_EMAIL;
 show('loginView',!user&&!guest);show('appView',!!user||guest);
 show('adminOpen',state.admin);show('logout',!!user);show('guestExit',guest);
}
function openAdmin(){if(!state.admin)return;$('adminModal').classList.add('open');}
function closeAdmin(){$('adminModal').classList.remove('open');}
$('adminOpen').addEventListener('click',openAdmin);
$('guestExit').addEventListener('click',()=>{state.guest=false;applySession(null,false);authMode('login');});
$('logout').addEventListener('click',async()=>{const {error}=await supabase.auth.signOut();if(error)message(error.message);});
document.querySelectorAll('[data-close="adminModal"]').forEach(button=>button.addEventListener('click',closeAdmin));
$('adminModal').addEventListener('click',event=>{if(event.target===$('adminModal'))closeAdmin();});
$('authSwitch').addEventListener('click',()=>authMode($('authForm').dataset.mode==='register'?'login':'register'));
$('guestAccess').addEventListener('click',()=>{applySession(null,true);});
let authBusy=false;
$('authForm').addEventListener('submit',async event=>{
 event.preventDefault();if(authBusy)return;
 const email=$('authEmail').value.trim(),password=$('authPassword').value,register=$('authForm').dataset.mode==='register';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){message('Escribe un correo electrónico válido.');$('authEmail').focus();return;}
 if(password.length<6){message('La contraseña debe tener al menos 6 caracteres.');$('authPassword').focus();return;}
 authBusy=true;$('authSubmit').disabled=true;message('');
 try{
  if(register){const {data,error}=await supabase.auth.signUp({email,password});if(error)throw error;message(data.session?'Cuenta creada. Entrando…':'Cuenta creada. Revisa tu correo para confirmar la cuenta.');}
  else{const {data,error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;if(data.user)applySession(data.user);}
 }catch(error){const raw=String(error?.message||'No se pudo completar la solicitud.');const lower=raw.toLowerCase();message(/invalid login credentials|invalid credentials/.test(lower)?'Correo o contraseña incorrectos.':/email not confirmed/.test(lower)?'Debes confirmar tu correo electrónico antes de iniciar sesión.':raw);}
 finally{authBusy=false;$('authSubmit').disabled=false;$('authSubmit').textContent=register?'Crear cuenta':'Iniciar sesión';}
});
$('forgotPassword').addEventListener('click',async()=>{
 const email=$('authEmail').value.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){message('Escribe primero un correo electrónico válido.');return;}
 const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin});message(error?.message||'Si el correo está registrado, recibirás un enlace para restablecer la contraseña.');
});
initCatalogDiscovery({supabase,canImport:()=>false,onImported:async()=>{}});
window.addEventListener('mi-anime:play-provider-source',event=>{
 const detail=event.detail||{};const status=$('providerStatus');
 if(status)status.textContent=detail.url?'Fuente resuelta correctamente. El nuevo reproductor se conectará en la siguiente integración.':'';
});
supabase.auth.onAuthStateChange((_event,session)=>{applySession(session?.user||null);});
try{
 const {data,error}=await supabase.auth.getSession();if(error)throw error;
 applySession(data.session?.user||null);
 if(!data.session)authMode('login');
}catch(error){applySession(null);authMode('login');message('No se pudo comprobar tu sesión. Comprueba tu conexión e inténtalo de nuevo.');console.error('Error al restaurar sesión:',error);}
