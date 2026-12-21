'use strict';
// Fit a similarity transform to two corresponding points in isotropic frame coordinates.
function twoPoint(p,q,r,s){
 const x=q.x-p.x,y=q.y-p.y,u=s.x-r.x,v=s.y-r.y,d=x*x+y*y;
 if(d<1e-8)return null;
 const a=(u*x+v*y)/d,b=(v*x-u*y)/d;
 return {a,b,x:r.x-a*p.x+b*p.y,y:r.y-b*p.x-a*p.y};
}
function refine(matches){
 let px=0,py=0,qx=0,qy=0,n=matches.length;
 for(const [p,q] of matches){px+=p.x;py+=p.y;qx+=q.x;qy+=q.y;}
 px/=n;py/=n;qx/=n;qy/=n;
 let d=0,a=0,b=0;
 for(const [p,q] of matches){
  const x=p.x-px,y=p.y-py,u=q.x-qx,v=q.y-qy;
  d+=x*x+y*y;a+=x*u+y*v;b+=x*v-y*u;
 }
 if(d<1e-8)return null;
 a/=d;b/=d;return {a,b,x:qx-a*px+b*py,y:qy-b*px-a*py};
}
function keypoints(pixels,w,h){
 const out=[];
 for(const step of [1,1.35,1.85]){
  const W=Math.floor(w/step),H=Math.floor(h/step),gray=new Float32Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const k=(Math.floor(y*step)*w+Math.floor(x*step))*4;
   gray[y*W+x]=.299*pixels[k]+.587*pixels[k+1]+.114*pixels[k+2];
  }
  const gx=new Float32Array(W*H),gy=new Float32Array(W*H);
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
   const j=y*W+x;
   gx[j]=(gray[j-W+1]+2*gray[j+1]+gray[j+W+1])-(gray[j-W-1]+2*gray[j-1]+gray[j+W-1]);
   gy[j]=(gray[j+W-1]+2*gray[j+W]+gray[j+W+1])-(gray[j-W-1]+2*gray[j-W]+gray[j-W+1]);
  }
  const candidates=[];
  for(let y=13;y<H-13;y+=2)for(let x=13;x<W-13;x+=2){
   let xx=0,yy=0,xy=0;
   for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
    const k=(y+j)*W+x+i,u=gx[k],v=gy[k];xx+=u*u;yy+=v*v;xy+=u*v;
   }
   const score=(xx*yy-xy*xy)/(xx+yy+1);
   if(score>1300)candidates.push({x,y,score});
  }
  candidates.sort((a,b)=>b.score-a.score);
  const chosen=[];
  for(const p of candidates){
   if(chosen.some(q=>(q.x-p.x)**2+(q.y-p.y)**2<64))continue;
   chosen.push(p);
   const desc=new Float32Array(64);
   for(let y=-10;y<10;y++)for(let x=-10;x<10;x++){
    const k=(p.y+y)*W+p.x+x,u=gx[k],v=gy[k];
    const z=((Math.atan2(v,u)/Math.PI+1)*4)%4, i=Math.floor(z), d=z-i;
    const n=(Math.floor((y+10)/5)*4+Math.floor((x+10)/5))*4;
    const mag=Math.hypot(u,v)*Math.exp(-(x*x+y*y)/155);
    desc[n+i]+=mag*(1-d);desc[n+(i+1)%4]+=mag*d;
   }
   const norm=Math.hypot(...desc)+1e-8;
   for(let k=0;k<64;k++)desc[k]=Math.min(.24,desc[k]/norm);
   const nn=Math.hypot(...desc)+1e-8;
   for(let k=0;k<64;k++)desc[k]/=nn;
   out.push({x:p.x*step,y:p.y*step,desc});
   if(chosen.length>=105)break;
  }
 }
 return out;
}
function nearest(A,B){
 return A.map(p=>{
  let first=Infinity,second=Infinity,index=-1;
  for(let j=0;j<B.length;j++){
   const q=B[j];let d=0;
   for(let k=0;k<64;k++)d+=(p.desc[k]-q.desc[k])**2;
   if(d<first){second=first;first=d;index=j;}else if(d<second)second=d;
  }
  return {index,okay:index>=0&&first<.39&&first<.80**2*second,first};
 });
}
function estimateAlignment(thenPixels,nowPixels,w,h){
 const a=keypoints(thenPixels,w,h),b=keypoints(nowPixels,w,h),ab=nearest(a,b),ba=nearest(b,a);
 const pairs=ab.map((p,i)=>p.okay&&ba[p.index].okay&&ba[p.index].index===i?[a[i],b[p.index],p.first]:null)
  .filter(Boolean).sort((p,q)=>p[2]-q[2]).filter((v,i,all)=>!all.slice(0,i).some(p=>Math.hypot(p[0].x-v[0].x,p[0].y-v[0].y)<5||Math.hypot(p[1].x-v[1].x,p[1].y-v[1].y)<5)).slice(0,84);
 if(pairs.length<6)return null;
 const tolerance=Math.max(3,Math.max(w,h)*.012);
 const allowed=t=>{const k=Math.hypot(t.a,t.b);return k>=.52&&k<=1.9&&Math.abs(Math.atan2(t.b,t.a))<Math.PI/7&&Math.hypot(t.a*w*.5-t.b*h*.5+t.x-w*.5,t.b*w*.5+t.a*h*.5+t.y-h*.5)<Math.max(w,h)*.52;};
 function errors(t){
  return pairs.map(([p,q])=>Math.hypot(t.a*p.x-t.b*p.y+t.x-q.x,t.b*p.x+t.a*p.y+t.y-q.y));
 }
 let hypotheses=[];
 for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++){
  const [p,r]=pairs[i],[q,s]=pairs[j];
  if(Math.hypot(p.x-q.x,p.y-q.y)<Math.max(w,h)*.12)continue;
  const m=twoPoint(p,q,r,s);if(!m||!allowed(m))continue;
  const err=errors(m);
  const n=err.filter(e=>e<tolerance).length;
  if(n>=6)hypotheses.push({m,n,score:err.reduce((a,e)=>a+Math.max(0,1-(e/tolerance)**2),0)});
 }
 hypotheses.sort((a,b)=>b.n-a.n||b.score-a.score);
 const best=hypotheses[0];if(!best||best.n<Math.max(6,pairs.length*.3))return null;
 const nearby=m=>Math.max(...[[0,0],[w,0],[0,h],[w,h]].map(([x,y])=>Math.hypot((m.a-best.m.a)*x-(m.b-best.m.b)*y+m.x-best.m.x,(m.b-best.m.b)*x+(m.a-best.m.a)*y+m.y-best.m.y)));
 if(hypotheses.some(h=>h.n>=best.n*.85&&nearby(h.m)>3.5*tolerance))return null;
 const inliers=pairs.filter((p,i)=>errors(best.m)[i]<tolerance);
 const xs=inliers.map(p=>p[0].x),ys=inliers.map(p=>p[0].y);
 if(Math.max(...xs)-Math.min(...xs)<w*.16||Math.max(...ys)-Math.min(...ys)<h*.13)return null;
 const final=refine(inliers);
 return final&&allowed(final)?final:null;
}
if(typeof module==='object')module.exports={twoPoint,estimateAlignment};
else self.onmessage=e=>{
 const {thenPixels,nowPixels,w,h}=e.data;
 try{self.postMessage({match:estimateAlignment(thenPixels,nowPixels,w,h)})}
 catch{self.postMessage({match:null})}
};

