// Premium app icon generator (runs on postinstall, incl. CI).
// Deep-navy gradient + gold shield + teal check, drawn pixel-by-pixel so no
// binary assets need to live in the repo snapshot.
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const crcTable = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c }
  return t
})()
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function pngRGBA(size, pixels) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6
  const rows = []
  for (let y = 0; y < size; y++) rows.push(Buffer.concat([Buffer.from([0]), pixels.subarray(y * size * 4, (y + 1) * size * 4)]))
  return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

const clamp01 = (v) => Math.max(0, Math.min(1, v))
const lerp = (a, b, t) => a + (b - a) * t
const mix = (c1, c2, t) => [lerp(c1[0],c2[0],t), lerp(c1[1],c2[1],t), lerp(c1[2],c2[2],t)]

// Shield outline as polygon in unit space (centered 0.5,0.5)
const SHIELD = [[0.5,0.16],[0.72,0.24],[0.72,0.48],[0.66,0.68],[0.5,0.84],[0.34,0.68],[0.28,0.48],[0.28,0.24]]
function distToSegment(px,py,x1,y1,x2,y2){
  const dx=x2-x1, dy=y2-y1, len2=dx*dx+dy*dy
  let t=len2?((px-x1)*dx+(py-y1)*dy)/len2:0; t=clamp01(t)
  const x=x1+t*dx, y=y1+t*dy; return Math.hypot(px-x,py-y)
}
function shieldDist(x,y){
  let d=Infinity
  for(let i=0;i<SHIELD.length;i++){const [x1,y1]=SHIELD[i],[x2,y2]=SHIELD[(i+1)%SHIELD.length];d=Math.min(d,distToSegment(x,y,x1,y1,x2,y2))}
  // inside test (ray cast)
  let inside=false
  for(let i=0,j=SHIELD.length-1;i<SHIELD.length;j=i++){
    const [xi,yi]=SHIELD[i],[xj,yj]=SHIELD[j]
    if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi)) inside=!inside
  }
  return inside?-d:d
}
const CHECK=[[0.40,0.50],[0.475,0.575],[0.615,0.42]]
function checkDist(x,y){return Math.min(distToSegment(x,y,...CHECK[0],...CHECK[1]),distToSegment(x,y,...CHECK[1],...CHECK[2]))}

function render(size, mode) {
  // mode: 'full' gradient bg, 'foreground' transparent, 'background' gradient only, 'mono' white on transparent, 'splash' dark bg
  const px = Buffer.alloc(size * size * 4)
  const navyTop=[13,27,52], navyBot=[5,8,18], gold=[232,196,118], goldDeep=[184,138,62], teal=[45,212,191]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u=x/size, v=y/size, i=(y*size+x)*4
      let rgb=null, alpha=255
      if (mode==='full'||mode==='background'||mode==='splash') {
        const glow=Math.max(0,1-Math.hypot(u-0.5,v-0.38)*1.6)
        rgb=mix(mix(navyTop,navyBot,v),[26,48,86],glow*0.55)
      } else { rgb=[0,0,0]; alpha=0 }
      if (mode!=='background') {
        const sd=shieldDist(u,v)
        const aa=1.5/size
        if (mode==='mono') {
          const cover=clamp01(0.5-sd/aa)
          if (cover>0){rgb=[255,255,255];alpha=Math.round(255*cover)}
        } else {
          // shield fill: subtle vertical sheen
          const fill=clamp01(0.5-(sd+0.012)/aa)
          if (fill>0){
            const sheen=mix([18,34,64],[9,16,34],v)
            rgb=mix(rgb,sheen,fill); alpha=255
          }
          // gold rim
          const rim=clamp01(1-Math.abs(sd)/0.014)
          if (rim>0){rgb=mix(rgb,mix(gold,goldDeep,v),rim);alpha=255}
          // inner hairline
          const inner=clamp01(1-Math.abs(sd+0.045)/0.004)
          if (inner>0){rgb=mix(rgb,gold,inner*0.35);alpha=255}
          // teal check
          const cd=checkDist(u,v)
          const check=clamp01(0.5-(cd-0.026)/aa)
          if (check>0){rgb=mix(rgb,teal,check);alpha=255}
        }
      }
      px[i]=Math.round(rgb[0]); px[i+1]=Math.round(rgb[1]); px[i+2]=Math.round(rgb[2]); px[i+3]=alpha
    }
  }
  return pngRGBA(size, px)
}

const out = [
  ['assets/images/icon.png', render(1024,'full')],
  ['assets/images/android-icon-foreground.png', render(1024,'foreground')],
  ['assets/images/android-icon-background.png', render(1024,'background')],
  ['assets/images/android-icon-monochrome.png', render(1024,'mono')],
  ['assets/images/splash-icon.png', render(1024,'splash')],
  ['assets/images/favicon.png', render(256,'full')],
]
for (const [file, data] of out) {
  const p = path.join(__dirname, '..', file)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, data)
  console.log('generated', file, data.length, 'bytes')
}
