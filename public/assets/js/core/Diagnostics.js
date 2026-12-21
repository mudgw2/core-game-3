export class Diagnostics {
 constructor(endpoint) {
  this.endpoint=endpoint;
  this.runtimeId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  this.events=[]; this.timer=null; this.started=performance.now();
  this.record('browser_instance_created',{user_agent:navigator.userAgent,platform:navigator.platform,language:navigator.language,
   viewport_width:innerWidth,viewport_height:innerHeight,device_pixel_ratio:devicePixelRatio,visibility:document.visibilityState,route:location.pathname});
 }
 record(name,context={}) {
  this.events.push({name,elapsed_ms:Math.max(0,performance.now()-this.started),context});
  if(this.events.length>=10)this.flush(); else if(!this.timer)this.timer=setTimeout(()=>this.flush(),2500);
 }
 installGlobalHandlers() {
  addEventListener('error',e=>this.record('window_error',{message:String(e.message||'Unknown error').slice(0,240)}));
  addEventListener('unhandledrejection',e=>this.record('unhandled_rejection',{message:String(e.reason?.message||e.reason||'Unhandled rejection').slice(0,240)}));
  document.addEventListener('visibilitychange',()=>this.record('visibility_changed',{visibility:document.visibilityState}));
 }
 async flush() {
  if(this.timer){clearTimeout(this.timer);this.timer=null;} if(!this.events.length)return;
  const batch=this.events.splice(0,20), body=JSON.stringify({runtime_id:this.runtimeId,events:batch});
  try {
   const response=await fetch(this.endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-CORE-Telemetry':'1'},
    credentials:'same-origin',keepalive:true,body});
   if(!response.ok)this.restore(batch);
  } catch { this.restore(batch); }
 }
 restore(batch){this.events.unshift(...batch);if(this.events.length>20)this.events.length=20;}
}
