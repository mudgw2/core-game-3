import { GeographicTilingScheme, Rectangle, Event } from 'cesium';

// Prototype projection: the canonical legacy axial grid is local, not a global
// atlas. Map it to a globe for preview only until a spherical atlas exists.
export class CoreSurfaceImageryProvider {
  constructor(data, ellipsoid) {
    const map = data.geography?.map;
    this.columns = Number(map?.columns);
    this.rows = Number(map?.rows);
    if (!this.columns || !this.rows || !Array.isArray(map?.hexes)) {
      throw new Error('CORE geography map is missing.');
    }
    this.cells = new Map(map.hexes.map(c => [c.q + ':' + c.r, c]));
    this.tilingScheme = new GeographicTilingScheme({ ellipsoid });
    this.rectangle = Rectangle.MAX_VALUE;
    this.tileWidth = 256;
    this.tileHeight = 256;
    this.minimumLevel = 0;
    this.maximumLevel = 20;
    this.hasAlphaChannel = false;
    this.errorEvent = new Event();
    this.credit = undefined;
    this.proxy = undefined;
    this.seed = 2166136261;
    for (const c of String(data.world.seed)) this.seed = Math.imul(this.seed ^ c.charCodeAt(0), 16777619) >>> 0;
  }

  noise(x, y, z) {
    const ix=Math.floor(x), iy=Math.floor(y), iz=Math.floor(z);
    const smooth=t=>t*t*(3-2*t), mix=(a,b,t)=>a+(b-a)*t;
    const u=smooth(x-ix), v=smooth(y-iy), w=smooth(z-iz);
    const hash=(a,b,c)=>{
      let h=this.seed ^ Math.imul(a,374761393) ^ Math.imul(b,668265263) ^ Math.imul(c,1274126177);
      h=Math.imul(h^(h>>>13),1274126177);
      return ((h^(h>>>16))>>>0)/4294967295;
    };
    const plane=k=>mix(mix(hash(ix,iy,k),hash(ix+1,iy,k),u),
      mix(hash(ix,iy+1,k),hash(ix+1,iy+1,k),u),v);
    return mix(plane(iz),plane(iz+1),w);
  }

  field(lon, lat) {
    const gx=(lon/(2*Math.PI)+0.5)*this.columns-0.5;
    const gy=Math.max(0,Math.min(this.rows-1,(0.5-lat/Math.PI)*this.rows-0.5));
    const q=Math.floor(gx), r=Math.floor(gy), u=gx-q, v=gy-r;
    const cell=(a,b)=>this.cells.get(((a%this.columns+this.columns)%this.columns)+':'+Math.min(this.rows-1,b));
    const val=c=>c?.water ? -0.2 : Number(c?.elevation_index ?? 0.08);
    const mix=(a,b,t)=>a+(b-a)*t;
    const base=mix(mix(val(cell(q,r)),val(cell(q+1,r)),u),
      mix(val(cell(q,r+1)),val(cell(q+1,r+1)),u),v);
    const cl=Math.cos(lat), x=cl*Math.cos(lon), y=Math.sin(lat), z=cl*Math.sin(lon);
    // Fixed continuous field at every tile level: zoom must not move coastlines.
    let detail=0, amp=0.085, freq=180;
    const octaves=10;
    for(let i=0;i<octaves;i++) {
      detail+=(this.noise(x*freq+13,y*freq+7,z*freq+19)-0.5)*amp;
      freq*=2; amp*=0.52;
    }
    return { h: base+detail, detail };
  }

  heightMeters(lon, lat, radiusMeters) {
    const { h, detail } = this.field(lon, lat);
    const polar = Math.max(0, Math.min(1, (Math.abs(lat) - 1.40 - detail * 0.4) / 0.04));
    return Math.max(0, h) * radiusMeters * 0.002 + polar * radiusMeters * 0.00015;
  }

  sample(lon, lat, level) {
    const { h, detail } = this.field(lon, lat);
    if(Math.abs(lat)>1.40+detail*0.4) return [195,207,207];
    if(h<0) return [35,77,104];
    if(h<0.025) return [133,132,104];
    if(h>0.55) return [133,128,118];
    if(h>0.23) return [121,117,83];
    return [76,113,74];
  }

  requestImage(x,y,level) {
    const rect=this.tilingScheme.tileXYToRectangle(x,y,level);
    const canvas=document.createElement('canvas');
    canvas.width=this.tileWidth; canvas.height=this.tileHeight;
    const ctx=canvas.getContext('2d');
    const img=ctx.createImageData(canvas.width,canvas.height);
    const width=rect.east-rect.west, height=rect.north-rect.south;
    for(let j=0;j<canvas.height;j++) for(let i=0;i<canvas.width;i++) {
      const lon=rect.west+(i+0.5)/canvas.width*width;
      const lat=rect.north-(j+0.5)/canvas.height*height;
      const rgb=this.sample(lon,lat,level);
      const p=(j*canvas.width+i)*4;
      img.data[p]=rgb[0]; img.data[p+1]=rgb[1]; img.data[p+2]=rgb[2]; img.data[p+3]=255;
    }
    ctx.putImageData(img,0,0);
    return Promise.resolve(canvas);
  }

  getTileCredits() { return undefined; }
  pickFeatures() { return undefined; }
}
