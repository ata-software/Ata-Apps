/* α1Q v19.5 — Magma Hexa Shield | self-contained, perspective-projected 3D geometry */
(() => {
    "use strict";

    const canvas = document.getElementById("hexaShieldCanvas");
    const overlay = document.getElementById("securityLockOverlay");
    const anchor = document.getElementById("hexaShieldAnchor");
    if (!canvas || !overlay || !anchor) return;
    const fxCtx = canvas.getContext("2d", { alpha: true });
    if (!fxCtx) return;
    let ctx=fxCtx;

    const TAU = Math.PI * 2;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const mix = (a, b, t) => a + (b - a) * t;
    const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
    const v3 = (x, y, z = 0) => ({ x, y, z });
    const add = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
    const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
    const scale = (v, s) => v3(v.x * s, v.y * s, v.z * s);
    const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
    const cross = (a, b) => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
    const unit = v => scale(v, 1 / (Math.hypot(v.x, v.y, v.z) || 1));
    const average = points => scale(points.reduce((a, b) => add(a, b), v3(0, 0)), 1 / points.length);
    // Compose rotations once for each rigid piece rather than evaluating trigonometry per face.
    function rotation(yaw,pitch,roll){
        const cy=Math.cos(yaw),sy=Math.sin(yaw),cx=Math.cos(pitch),sx=Math.sin(pitch),cz=Math.cos(roll),sz=Math.sin(roll);
        const a=cz*cy-sz*sx*sy, b=-sz*cx, c=cz*sy+sz*sx*cy,
              d=sz*cy+cz*sx*sy, e=cz*cx, f=sz*sy-cz*sx*cy,
              g=-cx*sy, h=sx, i=cx*cy;
        return v=>v3(a*v.x+b*v.y+c*v.z,d*v.x+e*v.y+f*v.z,g*v.x+h*v.y+i*v.z);
    }

    // A convex silhouette, sampled along sculpted shoulders and a tapered lower edge.
    const halfOutline = [
        [0, 1.42], [0.44, 1.31], [0.92, 1.16], [1.04, 1.03],
        [1.06, 0.66], [1.01, 0.27], [0.88, -0.10], [0.70, -0.45],
        [0.45, -0.78], [0.19, -1.07], [0, -1.26]
    ];
    const outline = [
        ...halfOutline.map(([x,y]) => v3(x,y)),
        ...halfOutline.slice(1,-1).reverse().map(([x,y]) => v3(-x,y))
    ].reverse(); // Counterclockwise for clipping and outward face normals.

    const surface = (x, y) => 0.23 * (1 - (x / 1.20) ** 2) + 0.045 * y;
    const zSurface = (p, offset = 0) => v3(p.x, p.y, surface(p.x, p.y) + offset);

    function clipPolygon(subject, bounds) {
        let result = subject;
        for (let i=0; i<bounds.length; i++) {
            const a=bounds[i], b=bounds[(i+1)%bounds.length], e=sub(b,a);
            const side=p=>e.x*(p.y-a.y)-e.y*(p.x-a.x);
            const input=result; result=[];
            if (!input.length) break;
            for(let j=0;j<input.length;j++) {
                const p=input[j], q=input[(j+1)%input.length];
                const dp=side(p), dq=side(q), pin=dp>=-1e-8, qin=dq>=-1e-8;
                if(pin) result.push(p);
                if(pin!==qin) {
                    const t=dp/(dp-dq);
                    result.push(v3(mix(p.x,q.x,t),mix(p.y,q.y,t)));
                }
            }
        }
        return result;
    }

    function area(points) {
        let a=0;
        points.forEach((p,i)=>{const q=points[(i+1)%points.length];a+=p.x*q.y-q.x*p.y;});
        return Math.abs(a)/2;
    }

    const pieces = [];
    let seed = 9937;
    function rnd() {
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        return seed/4294967296;
    }
    function makePiece(poly, kind, options={}) {
        const center=average(poly);
        const shrink=options.shrink ?? 0.94;
        const outer=poly.map(p=>add(center,scale(sub(p,center),shrink)));
        const width=options.bevel ?? 0.84;
        const inner=outer.map(p=>add(center,scale(sub(p,center),width)));
        const depth=options.depth ?? 0.105;
        const lift=options.lift ?? 0.0;
        const back=outer.map(p=>zSurface(p,lift-depth));
        const edge=outer.map(p=>zSurface(p,lift));
        const top=inner.map(p=>zSurface(p,lift+0.040));
        const origin=zSurface(center,lift);
        const vertices=[...back,...edge,...top].map(p=>sub(p,origin));
        const n=outer.length;
        const faces=[];
        const face=(indices,type)=>{
            const points=indices.map(i=>vertices[i]);
            const normal=unit(cross(sub(points[1],points[0]),sub(points[2],points[0])));
            faces.push({indices,type,normal});
        };
        for(let i=0;i<n;i++){
            const k=(i+1)%n;
            face([i,k,k+n,i+n],"wall");
            face([i+n,k+n,k+2*n,i+2*n],"bevel");
        }
        face(Array.from({length:n},(_,i)=>2*n+i), "cap");
        const theta=Math.atan2(center.y,center.x)+((rnd()-.5)*1.25);
        const spread=options.spread??(0.82+rnd()*.85);
        pieces.push({
            center:origin, vertices, faces, kind, variation:rnd(), phase:rnd()*TAU,
            edge:pieces.length%8,
            delay:options.delay??(.09+rnd()*.70+Math.hypot(center.x,center.y)*.15),
            duration:options.duration??(1.48+rnd()*.50),
            throw:v3(Math.cos(theta)*spread,Math.sin(theta)*spread,(rnd()-.30)*1.5),
            spin:v3((rnd()-.5)*2.8,(rnd()-.5)*4.5,(rnd()-.5)*3.8),
            rimPhase:options.rimPhase??0
        });
    }

    // Clip genuine extruded hexagonal plates to the curved shield, including the rim tiles.
    const radius=.214, stepX=Math.sqrt(3)*radius, stepY=radius*1.5;
    const interior=outline.map(p=>v3(p.x*.944,p.y*.953));
    for(let row=-5;row<=5;row++){
        for(let col=-4;col<=4;col++){
            const x=(col+((row&1)?0.5:0))*stepX, y=row*stepY;
            const poly=Array.from({length:6},(_,i)=>{
                const a=i*TAU/6+Math.PI/6;
                return v3(x+Math.cos(a)*radius,y+Math.sin(a)*radius);
            });
            const trimmed=clipPolygon(poly,interior);
            if(trimmed.length<3||area(trimmed)<.012)continue;
            const coreTile=Math.hypot(x,y-.12)<.40;
            makePiece(trimmed,coreTile?"core":"tile",{
                shrink:.954,bevel:.865,depth:.092,
                lift:coreTile?.028:0
            });
        }
    }

    // Twenty machined frame segments stand above the plates; their bevels catch the light.
    for(let i=0;i<outline.length;i++){
        const a=outline[i], b=outline[(i+1)%outline.length];
        const innerA=v3(a.x*.925,a.y*.937);
        const innerB=v3(b.x*.925,b.y*.937);
        makePiece([a,b,innerB,innerA],"rim",{
            shrink:.975,bevel:.84,depth:.15,lift:.086,
            delay:.75+(i%5)*.13,duration:1.50+rnd()*.35,
            spread:1.18,rimPhase:i/outline.length
        });
    }

    for(const piece of pieces)piece.assembledVertices=piece.vertices.map(v=>add(v,piece.center));
    const identity=v=>v;

    let gpu=null,gpuCanvas=null,backCanvas=null,backCtx=null,gpuAttempted=false,gpuBroken=false;
    let lastBackdrop=-Infinity;
    function ensureGpu() {
        if(gpuAttempted||!window.A1QHexaGPU?.create||!document.createElement||!canvas.parentNode)return;
        gpuAttempted=true;
        const backing=document.createElement("canvas"),mesh=document.createElement("canvas");
        for(const layer of [backing,mesh]){
            layer.className="hexa-shield-canvas";
            layer.setAttribute("aria-hidden","true");
            layer.style.visibility="hidden";
            canvas.parentNode.insertBefore(layer,canvas);
        }
        try{
            const backdrop=backing.getContext("2d",{alpha:true});
            const vertices=outline.map(p=>zSurface(v3(p.x*.986,p.y*.985),-.12));
            const engine=window.A1QHexaGPU.create(mesh,pieces,vertices);
            if(!engine||!backdrop)throw Error("GPU unavailable");
            gpu=engine;gpuCanvas=mesh;backCanvas=backing;backCtx=backdrop;
        }catch{
            backing.remove();mesh.remove();
        }
    }
    const canUseGpu=()=>!!(gpu&&!gpuBroken&&gpu.ready);

    const light=unit(v3(-.54,.76,1.42));
    const secondLight=unit(v3(.88,-.35,.65));
    const eyeHalf=unit(add(light,v3(0,0,1)));
    let width=0,height=0,pixelRatio=1,frameId=0,active=false;
    let shieldWidth=0,shieldHeight=0,centerX=0,centerY=0;
    let begin=0,elapsed=0,pageSuspended=false;
    let pose={yaw:0,pitch:0,roll:0,hover:0};
    let rotateWorld=rotation(0,0,0);
    let scalePx=1, lastQuality=0, qualityLevel=0;
    let previousFrameAt=null, slowFrames=0, goodFrames=0;
    const qualitySteps=[1,.86,.73,.62];
    // Pointer-driven yaw/pitch offsets. Frame-independent smoothing preserves the idle pose.
    let dragId=null, startX=0, startY=0, startYaw=0, startPitch=0;
    let dragYaw=0, dragPitch=0, targetYaw=0, targetPitch=0, previousPoseTime=null;

    function endDrag(event){
        if(dragId===null || (event?.pointerId!=null && event.pointerId!==dragId))return;
        const id=dragId;dragId=null;
        targetYaw=0;targetPitch=0;
        anchor.classList.remove("is-dragging");
        try { if(anchor.hasPointerCapture(id))anchor.releasePointerCapture(id); } catch {}
    }

    anchor.addEventListener("pointerdown",e=>{
        if(!active||elapsed<3.18||dragId!==null||(e.pointerType==="mouse"&&e.button!==0))return;
        e.preventDefault();
        dragId=e.pointerId;startX=e.clientX;startY=e.clientY;
        startYaw=dragYaw;startPitch=dragPitch;
        targetYaw=dragYaw;targetPitch=dragPitch;
        anchor.classList.add("is-dragging");
        try{anchor.setPointerCapture(e.pointerId);}catch{}
    });
    window.addEventListener("pointermove",e=>{
        if(e.pointerId!==dragId||dragId===null)return;
        const sensitivity=2.0/Math.max(140,Math.min(shieldWidth,shieldHeight));
        targetYaw=clamp(startYaw+(e.clientX-startX)*sensitivity,-1.02,1.02);
        targetPitch=clamp(startPitch+(e.clientY-startY)*sensitivity,-.82,.82);
    });
    window.addEventListener("pointerup",endDrag);
    window.addEventListener("pointercancel",endDrag);
    window.addEventListener("blur",()=>endDrag());
    anchor.addEventListener("lostpointercapture",endDrag);

    function updateDragPose(t){
        const dt=previousPoseTime===null?1/60:clamp(t-previousPoseTime,0,.05);
        previousPoseTime=t;
        const stiffness=dragId===null?8.5:26;
        const step=1-Math.exp(-stiffness*dt);
        dragYaw+=(targetYaw-dragYaw)*step;
        dragPitch+=(targetPitch-dragPitch)*step;
        if(dragId===null&&Math.abs(dragYaw)<.0008&&Math.abs(dragPitch)<.0008){
            dragYaw=0;dragPitch=0;
        }
    }

    function resize() {
        const r=canvas.getBoundingClientRect();
        if(!r.width||!r.height)return;
        width=canvas.clientWidth||r.width; height=canvas.clientHeight||r.height;
        const target=anchor.getBoundingClientRect();
        const sx=width/r.width,sy=height/r.height;
        shieldWidth=target.width*sx; shieldHeight=target.height*sy;
        centerX=(target.left-r.left+target.width*.5)*sx;
        centerY=(target.top-r.top+target.height*.484)*sy;
        pixelRatio=Math.min(1.65,window.devicePixelRatio||1,Math.sqrt(1700000/(width*height)))*qualitySteps[qualityLevel];
        function fit(layer,context,ratio){
            const pw=Math.max(1,Math.round(width*ratio)),ph=Math.max(1,Math.round(height*ratio));
            if(layer.width!==pw||layer.height!==ph){layer.width=pw;layer.height=ph;}
            context.setTransform(layer.width/width,0,0,layer.height/height,0,0);
        }
        fit(canvas,fxCtx,canUseGpu()?Math.min(1.25,pixelRatio):pixelRatio);
        if(backCanvas&&backCtx)fit(backCanvas,backCtx,Math.min(.85,pixelRatio));
        lastBackdrop=-Infinity;
    }

    function project(p) {
        const camera=5.6;
        const factor=camera/(camera-p.z);
        return {x:centerX+p.x*scalePx*factor,y:centerY-(p.y+pose.hover)*scalePx*factor,z:p.z};
    }
    function worldPoint(p) { return project(rotateWorld(p)); }
    function path(points) {
        ctx.beginPath();
        ctx.moveTo(points[0].x,points[0].y);
        for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);
        ctx.closePath();
    }
    function rgba(r,g,b,a=1) {
        return "rgba("+Math.round(clamp(r,0,255))+","+Math.round(clamp(g,0,255))+","+Math.round(clamp(b,0,255))+","+a+")";
    }

    // Incoming plates start outside the actual viewport, not the local shield box.
    // Eight groups cover all four sides plus the four corners.
    function spawnPoint(piece) {
        const margin=Math.max(18,scalePx*.30);
        const q=.13+.74*piece.variation;
        return [
            {x:width*q,y:-margin},
            {x:width+margin,y:-margin},
            {x:width+margin,y:height*q},
            {x:width+margin,y:height+margin},
            {x:width*(1-q),y:height+margin},
            {x:-margin,y:height+margin},
            {x:-margin,y:height*(1-q)},
            {x:-margin,y:-margin}
        ][piece.edge];
    }

    function glow(t,assembly) {
        // Soft projected magma illumination and a small elliptical hover shadow.
        const cx=centerX, cy=centerY, radius=Math.min(shieldWidth,shieldHeight)*.65;
        let halo=ctx.createRadialGradient(cx,cy,0,cx,cy,radius);
        halo.addColorStop(0,"rgba(150,35,21,"+(0.025+assembly*.10)+")");
        halo.addColorStop(.56,"rgba(119,22,18,0.065)");
        halo.addColorStop(1,"rgba(119,22,18,0)");
        ctx.fillStyle=halo;
        ctx.fillRect(cx-radius,cy-radius,radius*2,radius*2);
        ctx.save();
        ctx.translate(cx,cy+shieldHeight*.44);
        ctx.scale(1,.24);
        const r=scalePx*.85;
        const shadow=ctx.createRadialGradient(0,0,0,0,0,r);
        shadow.addColorStop(0,"rgba(0,0,0,0.38)");
        shadow.addColorStop(.45,"rgba(45,5,6,0.12)");
        shadow.addColorStop(1,"rgba(45,5,6,0)");
        ctx.fillStyle=shadow;
        ctx.fillRect(-r,-r,2*r,2*r);
        ctx.restore();

        // Subtle segmented energy tracks, inside the glow, behind the object.
        ctx.save();
        ctx.translate(cx,cy);
        ctx.rotate(-.29+Math.sin(t*.35)*.10);
        ctx.scale(1,.80);
        ctx.lineWidth=.7;
        for(let i=0;i<3;i++){
            const r=radius*(.76+i*.085);
            ctx.strokeStyle="rgba(172,52,32,"+(i===1?.12:.05)+")";
            ctx.beginPath();
            for(let j=0;j<4;j++){
                const a=t*(i%2===0?.16:-.12)+j*Math.PI/2+i*.28;
                ctx.arc(0,0,r,a,a+1.08);
                ctx.moveTo(Math.cos(a+Math.PI/2)*r,Math.sin(a+Math.PI/2)*r);
            }
            ctx.stroke();
        }
        ctx.restore();
    }

    function drawEmbers(t,assembly) {
        if(assembly<=0)return;
        for(let i=0;i<16;i++){
            const phase=(i*.61803398875+t*(.023+(i%4)*.006))%1;
            const x=centerX+Math.sin(i*8.17+t*.21)*shieldWidth*.57+(i%2?1:-1)*shieldWidth*.11;
            const y=centerY+shieldHeight*(.58-phase*1.19);
            const alpha=Math.sin(phase*Math.PI)*(.08+(i%5)*.024)*assembly;
            ctx.beginPath();ctx.arc(x,y,.55+(i%3)*.25,0,TAU);
            ctx.fillStyle=rgba(221,74,32,alpha);ctx.fill();
        }
    }

    function renderMesh(t) {
        const list=[];
        for(const piece of pieces) {
            const a=clamp((t-piece.delay)/piece.duration,0,1);
            if(t<piece.delay)continue;
            const remain=(1-a)**2.25;
            const oscillation=Math.sin(a*Math.PI*3.4)*(1-a)*.020;
            const assembling=remain+oscillation;
            const pos=add(piece.center,v3(0,0,piece.throw.z*remain*.72));
            const localRot=a>=1?identity:rotation(piece.spin.y*assembling,piece.spin.x*assembling,piece.spin.z*assembling);
            const worldVertices=a>=1?piece.assembledVertices.map(rotateWorld):piece.vertices.map(v=>rotateWorld(add(localRot(v),pos)));
            const screenVertices=worldVertices.map(project);
            if(a<1){
                const start=spawnPoint(piece), finish=worldPoint(pos);
                const dx=start.x-finish.x,dy=start.y-finish.y;
                const arc=Math.sin(a*Math.PI)*remain*(piece.variation-.5)*.35;
                const mx=dx*remain-dy*arc,my=dy*remain+dx*arc;
                for(const p of screenVertices){p.x+=mx;p.y+=my;}
                if(screenVertices.every(p=>p.x<0)||screenVertices.every(p=>p.x>width)||
                   screenVertices.every(p=>p.y<0)||screenVertices.every(p=>p.y>height))continue;
                // Narrow, fading ember trails follow the tumbling pieces into the shield.
                if(a>.02&&a<.76){
                    const cx=finish.x+mx,cy=finish.y+my;
                    const len=Math.hypot(dx,dy)||1,trail=Math.min(28,scalePx*.24)*remain;
                    ctx.beginPath();ctx.moveTo(cx,cy);
                    ctx.lineTo(cx+dx/len*trail,cy+dy/len*trail);
                    ctx.lineWidth=.8;ctx.strokeStyle=rgba(190,53,29,.18*remain);ctx.stroke();
                }
            }
            for(const f of piece.faces) {
                const norm=rotateWorld(localRot(f.normal));
                if(norm.z<.012)continue;
                const points=f.indices.map(i=>screenVertices[i]);
                const depth=f.indices.reduce((sum,i)=>sum+worldVertices[i].z,0)/f.indices.length;
                list.push({points,depth,norm,type:f.type,piece,a});
            }
        }
        list.sort((a,b)=>a.depth-b.depth);

        for(const f of list) {
            const {piece,piece:{variation,kind},norm,points,type,a}=f;
            const diffuse=Math.max(0,dot(norm,light));
            const rim=Math.max(0,dot(norm,secondLight));
            const spec=Math.pow(Math.max(0,dot(norm,eyeHalf)),20);
            const wave=.5+.5*Math.sin(t*2.15+piece.center.y*3.2+piece.center.x*.8+piece.phase*.18);
            const glint=Math.exp(-(((piece.center.x-1.5*Math.sin(t*.63))*.95)**2));
            const cap=type==="cap";
            const bevel=type==="bevel";
            const intensity=(kind==="rim"?21:11)+diffuse*(kind==="rim"?72:43)+variation*17+rim*12+spec*24;
            const edgeGlow=kind==="rim"?.75+.25*Math.sin(t*2.7+piece.rimPhase*TAU*2):(.36+wave*.53);
            path(points);
            if(cap){
                let base;
                if(kind==="core")base=[13+intensity*.31,9+intensity*.22,10+intensity*.24];
                else if(kind==="rim")base=[21+intensity*.53,15+intensity*.34,15+intensity*.31];
                else base=[10+intensity*.39,10+intensity*.31,12+intensity*.30];
                // Fine local specular gradient gives every plate a machined, metallic surface.
                let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
                for(const p of points){minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);}
                if(qualityLevel<3&&maxX-minX>.7&&maxY-minY>.7) {
                    const g=ctx.createLinearGradient(minX,minY,maxX,maxY);
                    const s=9+glint*9+spec*14;
                    g.addColorStop(0,rgba(base[0]+s,base[1]+s*.72,base[2]+s*.62));
                    g.addColorStop(.40,rgba(...base));
                    g.addColorStop(.58,rgba(base[0]-5,base[1]-5,base[2]-3));
                    g.addColorStop(1,rgba(base[0]+10,base[1]+5,base[2]+4));
                    ctx.fillStyle=g;
                }else ctx.fillStyle=rgba(...base);
            } else if(bevel) {
                const e=kind==="rim"?edgeGlow*20:edgeGlow*11;
                ctx.fillStyle=rgba(27+diffuse*65+spec*32+e*1.9,17+diffuse*30+e*.62,17+diffuse*23+e*.18);
            }else {
                ctx.fillStyle=rgba(12+diffuse*25,7+diffuse*13+rim*7,9+diffuse*12+rim*6);
            }
            ctx.fill();
            if(cap) {
                ctx.lineWidth=kind==="rim"?.78:.56;
                ctx.strokeStyle=kind==="rim"?rgba(198+spec*36,83+spec*66,51+spec*40,.73):
                    rgba(113+edgeGlow*94+spec*25,33+edgeGlow*38,22+edgeGlow*13,.56+edgeGlow*.32);
                ctx.stroke();
                // Tiny broken lava veins inside selected obsidian plates, with controlled heat.
                if(kind==="tile" && a>.93 && variation>.72 && points.length>=5){
                    const center=average(points.map(p=>v3(p.x,p.y)));
                    const start=points[Math.floor(piece.phase)%points.length];
                    const target=points[(Math.floor(piece.phase)+2)%points.length];
                    const vein=[add(scale(start,.83),scale(center,.17)),
                        add(scale(start,.46),add(scale(center,.44),scale(target,.10))),
                        add(scale(start,.24),add(scale(center,.57),scale(target,.19))),
                        add(scale(center,.47),scale(target,.53))];
                    const heat=.25+.55*wave;
                    ctx.beginPath();ctx.moveTo(vein[0].x,vein[0].y);
                    for(let i=1;i<vein.length;i++)ctx.lineTo(vein[i].x,vein[i].y);
                    ctx.strokeStyle=rgba(113,19,11,.28+heat*.35);ctx.lineWidth=2.0;ctx.stroke();
                    ctx.strokeStyle=rgba(240,71,23,heat*.66);ctx.lineWidth=.62;ctx.stroke();
                }
                // The top-facing edge catches a bright, moving highlight.
                const p=points.reduce((u,v)=>v.y<u.y?v:u,points[0]);
                const ix=points.indexOf(p),q=points[(ix+1)%points.length];
                ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);
                ctx.lineWidth=.8;
                ctx.strokeStyle=rgba(218+spec*30,156+spec*70,123+spec*55,.20+spec*.48+glint*.16);
                ctx.stroke();
            }else if(bevel&&kind==="rim"){
                ctx.strokeStyle=rgba(219,94,49,.34*edgeGlow);
                ctx.lineWidth=.65;ctx.stroke();
            }
        }
        return list.length;
    }

    function trace3D(points) {
        const p=points.map(worldPoint);
        ctx.beginPath();ctx.moveTo(p[0].x,p[0].y);
        for(let i=1;i<p.length;i++)ctx.lineTo(p[i].x,p[i].y);
    }

    function backplate(assembly,t) {
        if(assembly<=0)return;
        const points=outline.map(p=>worldPoint(zSurface(v3(p.x*.986,p.y*.985),-.12)));
        ctx.save();
        ctx.globalAlpha=assembly;
        path(points);
        const g=ctx.createLinearGradient(centerX-shieldWidth*.26,centerY-shieldHeight*.35,centerX+shieldWidth*.26,centerY+shieldHeight*.44);
        const pulse=.5+.5*Math.sin(t*1.7);
        g.addColorStop(0,rgba(103+pulse*28,19+pulse*9,12));
        g.addColorStop(.43,rgba(176+pulse*35,38+pulse*17,13));
        g.addColorStop(1,"#5e110d");
        ctx.fillStyle=g;ctx.fill();
        ctx.strokeStyle="#9f3423";ctx.lineWidth=.95;ctx.stroke();
        ctx.restore();
    }

    function metalReflection(t,assembly){
        if(assembly<=0)return;
        const pts=outline.map(p=>worldPoint(zSurface(v3(p.x*.973,p.y*.973),.135)));
        ctx.save();
        path(pts);ctx.clip();
        const sweep=(t*.23)%1.8-.90;
        const x=centerX+shieldWidth*sweep;
        const g=ctx.createLinearGradient(x-shieldWidth*.15,centerY-shieldHeight*.37,x+shieldWidth*.27,centerY+shieldHeight*.28);
        g.addColorStop(0,"rgba(165,91,65,0)");
        g.addColorStop(.37,"rgba(165,91,65,0)");
        g.addColorStop(.49,"rgba(202,145,110,0.095)");
        g.addColorStop(.53,"rgba(230,193,169,0.13)");
        g.addColorStop(.57,"rgba(200,115,85,0.065)");
        g.addColorStop(.71,"rgba(165,91,65,0)");
        g.addColorStop(1,"rgba(165,91,65,0)");
        ctx.globalAlpha=assembly;
        ctx.globalCompositeOperation="screen";
        ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
        ctx.restore();
    }

    function shieldTrim(t,assembly) {
        if(assembly<=0)return;
        const outer=outline.map(p=>zSurface(p,.133));
        const inner=outline.map(p=>zSurface(v3(p.x*.929,p.y*.941),.132));
        function border(points, color, lineWidth){
            path(points.map(worldPoint));
            ctx.strokeStyle=color;ctx.lineWidth=lineWidth;ctx.lineJoin="round";ctx.stroke();
        }
        border(outer,rgba(77,28,24,.85*assembly),1.15);
        border(inner,rgba(211,57,29,.27*assembly),2.25);
        border(inner,rgba(222,100,55,(.46+.17*Math.sin(t*2.1))*assembly),.76);

        // Illuminated hexagonal core set into the armor, with a beveled face and etched emblem.
        const center=v3(0,.17,0);
        const innerHex=(r,z)=>Array.from({length:6},(_,i)=>{
            const a=TAU*i/6+Math.PI/6;
            return zSurface(v3(center.x+Math.cos(a)*r,center.y+Math.sin(a)*r),z);
        });
        const r1=innerHex(.387,.116),r2=innerHex(.335,.151),r3=innerHex(.270,.166);
        const p1=r1.map(worldPoint),p2=r2.map(worldPoint),p3=r3.map(worldPoint);
        ctx.save();
        ctx.globalAlpha=assembly;
        path(p1);ctx.fillStyle="#261011";ctx.fill();
        ctx.lineWidth=3.2;ctx.strokeStyle="rgba(194,47,25,.46)";ctx.stroke();
        ctx.lineWidth=1;ctx.strokeStyle="#e49a6b";ctx.stroke();
        path(p2);
        const gc=worldPoint(zSurface(center,.16));
        const gradient=ctx.createRadialGradient(gc.x-scalePx*.04,gc.y-scalePx*.08,0,gc.x,gc.y,scalePx*.36);
        gradient.addColorStop(0,"#46211a");gradient.addColorStop(.44,"#271013");gradient.addColorStop(1,"#0e0a0b");
        ctx.fillStyle=gradient;ctx.fill();ctx.strokeStyle="#9d3b27";ctx.lineWidth=.85;ctx.stroke();
        path(p3);
        ctx.strokeStyle=rgba(207,83,42,.46+.18*Math.sin(t*2.6));ctx.lineWidth=.9;ctx.stroke();
        // Project the original α1Q wordmark onto the planar metal surface.
        const O=worldPoint(zSurface(center,.177)), X=worldPoint(zSurface(v3(.10,.17),.177));
        const Y=worldPoint(zSurface(v3(0,.27),.177));
        ctx.transform((X.x-O.x)/10,(X.y-O.y)/10,-(Y.x-O.x)/10,-(Y.y-O.y)/10,O.x,O.y);
        ctx.textAlign="center";ctx.textBaseline="middle";
        ctx.font='700 20px "Magma Brand", "Magma Text", serif';
        ctx.fillStyle="#edd8c6";ctx.fillText("α1Q",0,.5);
        ctx.restore();
    }

    // Procedural electrical discharges. Each bolt is a short, split polyline on the
    // metallic rim, with a white core and a narrow crimson halo, plus tiny ballistic sparks.
    const strikes=[];
    let nextStrike=.6;
    function createStrike(t) {
        const surfaceBolt=rnd()<.44 && t>2.8;
        let start,end,dir,tangent;
        if(surfaceBolt){
            const tiles=pieces.filter(p=>p.kind==="tile"&&Math.hypot(p.center.x,p.center.y-.17)>.52);
            const tile=tiles[Math.floor(rnd()*tiles.length)];
            const a=rnd()*TAU;
            dir=v3(Math.cos(a),Math.sin(a));
            tangent=v3(-dir.y,dir.x);
            const s=add(tile.center,scale(dir,-.11));
            const e=add(tile.center,add(scale(dir,.12+rnd()*.06),scale(tangent,(rnd()-.5)*.11)));
            start=zSurface(s,.071);
            end=zSurface(e,.078);
        }else{
            const i=Math.floor(rnd()*outline.length),a=outline[i],b=outline[(i+1)%outline.length];
            const u=.12+rnd()*.63;
            const p=add(a,scale(sub(b,a),u));
            dir=unit(v3(p.x,p.y*.95,0));
            tangent=v3(-dir.y,dir.x,0);
            start=zSurface(p,.12);
            end=add(start,add(scale(dir,.065+rnd()*.11),scale(tangent,(rnd()-.5)*.40)));
            end.z+=.04+rnd()*.035;
        }
        const jitter=(a,b,n,amp)=>{
            const pts=[a];
            const d=sub(b,a);
            const normal=unit(v3(-d.y,d.x,0));
            for(let j=1;j<n;j++){
                const f=j/n;
                pts.push(add(add(a,scale(d,f)),scale(normal,(rnd()-.5)*amp*Math.sin(f*Math.PI))));
            }
            pts.push(b);
            return pts;
        };
        const main=jitter(start,end,6,.095);
        const branchAt=main[2];
        const branchEnd=add(branchAt,add(scale(dir,.06+rnd()*.075),scale(tangent,(rnd()>.5?1:-1)*.11)));
        const branch=jitter(branchAt,branchEnd,4,.055);
        const particles=Array.from({length:3+Math.floor(rnd()*4)},()=>{
            const v=add(scale(dir,.29+rnd()*.53),scale(tangent,(rnd()-.5)*.9));v.z=.06+rnd()*.21;
            return {v,size:.45+rnd()*.5,life:.18+rnd()*.32};
        });
        strikes.push({born:t,main,branch,start,particles,life:.11+rnd()*.095});
    }

    function drawElectrical(t,assembly) {
        if(t<1.35)return;
        while(t>=nextStrike){
            if(strikes.length<7&&assembly>.15)createStrike(t);
            nextStrike=t+.13+rnd()*.29;
        }
        ctx.save();ctx.lineCap="round";ctx.lineJoin="round";
        for(let i=strikes.length-1;i>=0;i--){
            const s=strikes[i],age=t-s.born;
            if(age>.60){strikes.splice(i,1);continue;}
            if(age<s.life){
                const fade=(1-age/s.life)*assembly;
                const flicker=.70+.30*Math.sin(age*145+s.born*30)**2;
                for(const line of [s.main,s.branch]){
                    trace3D(line);
                    ctx.strokeStyle=rgba(192,30,16,.21*fade*flicker);ctx.lineWidth=4;ctx.stroke();
                    ctx.strokeStyle=rgba(243,82,36,.83*fade*flicker);ctx.lineWidth=1.75;ctx.stroke();
                    ctx.strokeStyle=rgba(255,223,172,.98*fade*flicker);ctx.lineWidth=.64;ctx.stroke();
                }
            }
            for(const part of s.particles){
                if(age>=part.life)continue;
                const alpha=(1-age/part.life)*assembly;
                const travel=a=>add(s.start,add(scale(part.v,a),v3(0,-.64*a*a,0)));
                const p=worldPoint(travel(age)),old=worldPoint(travel(Math.max(0,age-.035)));
                ctx.beginPath();ctx.moveTo(old.x,old.y);ctx.lineTo(p.x,p.y);
                ctx.lineWidth=part.size*1.8;ctx.strokeStyle=rgba(231,68,30,.75*alpha);ctx.stroke();
                ctx.beginPath();ctx.arc(p.x,p.y,part.size,0,TAU);ctx.fillStyle=rgba(255,188,112,alpha);ctx.fill();
            }
        }
        ctx.restore();
    }

    function drawFlightTrails(t) {
        if(t>3.3)return;
        for(const piece of pieces){
            const a=clamp((t-piece.delay)/piece.duration,0,1);
            if(a<=.02||a>=.76)continue;
            const remain=(1-a)**2.25;
            const pos=add(piece.center,v3(0,0,piece.throw.z*remain*.72));
            const start=spawnPoint(piece),finish=worldPoint(pos);
            const dx=start.x-finish.x,dy=start.y-finish.y;
            const arc=Math.sin(a*Math.PI)*remain*(piece.variation-.5)*.35;
            const cx=finish.x+dx*remain-dy*arc,cy=finish.y+dy*remain+dx*arc;
            const len=Math.hypot(dx,dy)||1,trail=Math.min(28,scalePx*.24)*remain;
            ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(cx+dx/len*trail,cy+dy/len*trail);
            ctx.lineWidth=.8;ctx.strokeStyle=rgba(190,53,29,.18*remain);ctx.stroke();
        }
    }

    function drawFrame(t) {
        if(!width||!height)return 0;
        ctx=fxCtx;
        ctx.clearRect(0,0,width,height);
        const assembled=smooth((t-2.12)/1.07);
        updateDragPose(t);
        pose={yaw:clamp(-.13+Math.sin(t*.89)*.28+dragYaw,-1.12,1.12),
              pitch:clamp(.075+Math.cos(t*.72)*.085+dragPitch,-.92,.92),
              roll:Math.sin(t*.52)*.025, hover:Math.sin(t*1.45)*.032};
        rotateWorld=rotation(pose.yaw,pose.pitch,pose.roll);
        scalePx=Math.min(shieldWidth/3.02,shieldHeight/3.53);
        let rendered=false;
        if(canUseGpu()){
            try{
                rendered=gpu.draw({time:t,assembly:assembled,pose,width,height,centerX,centerY,shieldWidth,shieldHeight,scalePx,ratio:pixelRatio});
            }catch{
                gpuBroken=true;gpu.hide();
            }
        }
        let drawn;
        if(rendered){
            backCanvas.style.visibility="visible";
            // The slow background is separate; moving solid tiles remain at display refresh rate.
            if(t<3.3||t-lastBackdrop>=.032||t<lastBackdrop){
                ctx=backCtx;
                ctx.clearRect(0,0,width,height);
                glow(t,assembled);drawEmbers(t,assembled);drawFlightTrails(t);
                lastBackdrop=t;
            }
            ctx=fxCtx;drawn=gpu.vertexCount;
        }else{
            if(gpu)gpu.hide();
            if(backCanvas)backCanvas.style.visibility="hidden";
            ctx=fxCtx;
            glow(t,assembled);drawEmbers(t,assembled);backplate(assembled,t);
            drawn=renderMesh(t);
        }
        metalReflection(t,assembled);
        shieldTrim(t,assembled);
        drawElectrical(t,smooth((t-1.25)/1.5));
        return drawn;
    }

    function visible() {
        return overlay.classList.contains("active") && !document.hidden && !pageSuspended;
    }
    function stop(reset=false){
        if(frameId)cancelAnimationFrame(frameId);
        frameId=0; active=false;
        previousFrameAt=null;slowFrames=0;goodFrames=0;
        if(gpu)gpu.hide();
        if(backCanvas)backCanvas.style.visibility="hidden";
        lastBackdrop=-Infinity;
        endDrag();
        previousPoseTime=null;
        if(reset){
            // A new visible session always assembles the shield from the edges again.
            begin=0;elapsed=0;strikes.length=0;nextStrike=.6;
            if(width&&height)fxCtx.clearRect(0,0,width,height);
            dragYaw=0;dragPitch=0;targetYaw=0;targetPitch=0;
        }
    }
    function tick(now){
        if(!active||!visible()){stop(true);return;}
        if(!begin)begin=now;
        const started=performance.now();
        elapsed=(now-begin)/1000;
        drawFrame(elapsed);
        const cost=performance.now()-started;
        const delta=previousFrameAt===null?16.67:now-previousFrameAt;
        previousFrameAt=now;
        const slow=delta>21.5||cost>12.0;
        slowFrames=slow?slowFrames+1:Math.max(0,slowFrames-1.5);
        goodFrames=!slow&&cost<8.5?goodFrames+1:0;
        if(slowFrames>=12&&qualityLevel<qualitySteps.length-1&&now-lastQuality>900){
            qualityLevel++;slowFrames=0;goodFrames=0;lastQuality=now;resize();
        }else if(goodFrames>=240&&qualityLevel>0&&now-lastQuality>5000){
            qualityLevel--;goodFrames=0;slowFrames=0;lastQuality=now;resize();
        }
        frameId=requestAnimationFrame(tick);
    }
    function sync(){
        if(!visible()){stop(true);return;}
        if(active)return;
        ensureGpu();
        resize();
        lastQuality=performance.now();
        previousFrameAt=null;
        begin=performance.now()-elapsed*1000;
        active=true;
        frameId=requestAnimationFrame(tick);
    }
    if(window.A1QHexaGPU?.create&&document.createElement){
        const countdown=document.getElementById("countdownOverlay");
        if(countdown){
            new MutationObserver(()=>{
                if(countdown.classList.contains("active")&&!gpuAttempted)ensureGpu();
            }).observe(countdown,{attributes:true,attributeFilter:["class"]});
        }
    }
    new MutationObserver(sync).observe(overlay,{attributes:true,attributeFilter:["class"]});
    document.addEventListener("visibilitychange",sync);
    window.addEventListener("pagehide",()=>{pageSuspended=true;stop(true);});
    window.addEventListener("pageshow",()=>{pageSuspended=false;sync();});
    if("ResizeObserver" in window){
        const observer=new ResizeObserver(()=>{if(active)resize();});
        observer.observe(canvas); observer.observe(anchor);
    }
    else window.addEventListener("resize",()=>{ if(active)resize(); },{passive:true});
    if(document.fonts?.ready)document.fonts.ready.then(()=>{if(active)resize();});
    sync();
})();
