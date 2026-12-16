/* α1Q Magma — compact WebGL mesh renderer.
   One static mesh buffer, GPU assembly/projection/lighting, adaptive viewport.
   Canvas2D remains the independent fallback and effects layer. */
(() => {
    "use strict";
    const VERTEX = `
precision highp float;
attribute vec3 aLocal;
attribute vec3 aNormal;
attribute vec3 aCenter;
attribute vec4 aMeta;
attribute vec4 aMotion;
attribute vec4 aSpin;
attribute float aEdge;
uniform vec2 uViewport;
uniform vec2 uCenter;
uniform vec2 uOrigin;
uniform vec2 uSize;
uniform float uScale;
uniform float uHover;
uniform float uTime;
uniform mediump float uAssembly;
uniform mat3 uWorld;
varying mediump vec4 vColor;
varying mediump vec4 vFx;
varying mediump vec4 vInfo;

mat3 rotation(float yaw,float pitch,float roll) {
    float cy=cos(yaw),sy=sin(yaw),cx=cos(pitch),sx=sin(pitch),cz=cos(roll),sz=sin(roll);
    return mat3(
        cz*cy-sz*sx*sy, sz*cy+cz*sx*sy, -cx*sy,
        -sz*cx, cz*cx, sx,
        cz*sy+sz*sx*cy, sz*sy-cz*sx*cy, cx*cy
    );
}
vec2 projectPoint(vec3 p) {
    return uCenter + vec2(p.x,-(p.y+uHover))*uScale*5.6/(5.6-p.z);
}
vec2 spawnPoint(float edge,float variation) {
    float m=max(18.0,uScale*.30),q=.13+.74*variation;
    if(edge<.5)return vec2(uViewport.x*q,-m);
    if(edge<1.5)return vec2(uViewport.x+m,-m);
    if(edge<2.5)return vec2(uViewport.x+m,uViewport.y*q);
    if(edge<3.5)return uViewport+vec2(m);
    if(edge<4.5)return vec2(uViewport.x*(1.0-q),uViewport.y+m);
    if(edge<5.5)return vec2(-m,uViewport.y+m);
    if(edge<6.5)return vec2(-m,uViewport.y*(1.0-q));
    return vec2(-m);
}
void main() {
    float kind=aMeta.x,type=aMeta.y,variation=aMeta.z,phase=aMeta.w;
    bool backplate=kind>2.5;
    float a=backplate?1.0:clamp((uTime-aMotion.x)/aMotion.y,0.0,1.0);
    float remain=pow(1.0-a,2.25);
    float assembling=remain+sin(a*10.681415)*(1.0-a)*.02;
    mat3 local=rotation(aSpin.y*assembling,aSpin.x*assembling,aSpin.z*assembling);
    vec3 pos=aCenter+vec3(0.0,0.0,aMotion.w*remain*.72);
    vec3 world=uWorld*(local*aLocal+pos);
    vec3 n=normalize(uWorld*local*aNormal);
    vec2 screen=projectPoint(world);
    if(!backplate && a<1.0){
        vec2 delta=spawnPoint(aMotion.z,variation)-projectPoint(uWorld*pos);
        float arc=sin(a*3.14159265)*remain*(variation-.5)*.35;
        screen+=delta*remain+vec2(-delta.y,delta.x)*arc;
    }
    vec2 ndc=(screen-uOrigin)/uSize*2.0-1.0;
    float w=5.6-world.z;
    gl_Position=vec4(ndc.x*w,-ndc.y*w,(13.0/11.0)*w-24.0/11.0,w);

    float diffuse=max(0.0,dot(n,normalize(vec3(-.54,.76,1.42))));
    float rim=max(0.0,dot(n,normalize(vec3(.88,-.35,.65))));
    float spec=pow(max(0.0,dot(n,normalize(normalize(vec3(-.54,.76,1.42))+vec3(0.0,0.0,1.0)))),20.0);
    float wave=.5+.5*sin(uTime*2.15+aCenter.y*3.2+aCenter.x*.8+phase*.18);
    float glint=exp(-pow(abs((aCenter.x-1.5*sin(uTime*.63))*.95),2.0));
    bool isRim=kind>1.5;
    float intensity=(isRim?21.0:11.0)+diffuse*(isRim?72.0:43.0)+variation*17.0+rim*12.0+spec*24.0;
    float edgeGlow=isRim?.75+.25*sin(uTime*2.7+aSpin.w*12.56637):.36+wave*.53;
    vec3 color;
    if(backplate) {
        float pulse=.5+.5*sin(uTime*1.7);
        float gradient=clamp((aLocal.y+1.3)/2.75,0.0,1.0);
        color=mix(vec3(94.0,17.0,13.0),vec3(173.0+pulse*34.0,38.0+pulse*16.0,13.0),gradient);
    } else if(type>1.5) {
        if(isRim) color=vec3(21.0+intensity*.53,15.0+intensity*.34,15.0+intensity*.31);
        else if(kind>.5) color=vec3(13.0+intensity*.31,9.0+intensity*.22,10.0+intensity*.24);
        else color=vec3(10.0+intensity*.39,10.0+intensity*.31,12.0+intensity*.30);
    } else if(type>.5) {
        float e=edgeGlow*(isRim?20.0:11.0);
        color=vec3(27.0+diffuse*65.0+spec*32.0+e*1.9,17.0+diffuse*30.0+e*.62,17.0+diffuse*23.0+e*.18);
    } else color=vec3(12.0+diffuse*25.0,7.0+diffuse*13.0+rim*7.0,9.0+diffuse*12.0+rim*6.0);
    float alpha=backplate?uAssembly:1.0;
    if((!backplate && (uTime<aMotion.x || n.z<.012)) || (backplate && uAssembly<=0.0)) {
        gl_Position=vec4(2.0,2.0,2.0,1.0);
        alpha=0.0;
    }
    vColor=vec4(color/255.0,alpha);
    vFx=vec4(type,aEdge,edgeGlow,spec+glint*.45);
    vInfo=vec4(aLocal.xy,kind,variation);
}`;
    const FRAGMENT = `
precision mediump float;
varying mediump vec4 vColor;
varying mediump vec4 vFx;
varying mediump vec4 vInfo;
uniform mediump float uFxTime;
uniform mediump float uAssembly;
void main() {
    if(vColor.a<=0.0)discard;
    vec3 col=vColor.rgb;
    float type=vFx.x,edge=vFx.y,heat=vFx.z,spec=vFx.w,kind=vInfo.z;
    vec2 local=vInfo.xy;
    if(kind<2.5 && type>1.5) {
        float gradient=clamp(.5+local.x*2.0-local.y*2.5,0.0,1.0);
        col+=vec3(.06,.044,.035)*(gradient-.35+spec*.7);
        float seam=1.0-smoothstep(.015,.085,edge);
        vec3 copper=kind>1.5?vec3(.65,.27,.15):vec3(.35+heat*.42,.10+heat*.18,.055+heat*.08);
        col=mix(col,copper,seam*(kind>1.5?.78:.72));
        if(kind<.5 && vInfo.w>.72 && uAssembly>.8){
            float jag=sin(local.x*38.0+vInfo.w*11.0)*.018+cos(local.x*76.0)*.008;
            float vein=(1.0-smoothstep(.002,.008,abs(local.y-jag-local.x*.21)))*
                       smoothstep(.12,.29,edge)*(1.0-smoothstep(.08,.15,abs(local.x)));
            col=mix(col,vec3(.80,.18,.045),vein*(.24+.27*sin(uFxTime*2.15+vInfo.w*12.0)));
        }
    }
    gl_FragColor=vec4(clamp(col,0.0,1.0)*vColor.a,vColor.a);
}`;
    const STRIDE=22;
    const ATTRIBUTES=[
        ["aLocal",3,0],["aNormal",3,3],["aCenter",3,6],["aMeta",4,9],
        ["aMotion",4,13],["aSpin",4,17],["aEdge",1,21]
    ];
    const avg=points=>{
        let x=0,y=0,z=0;
        for(const p of points){x+=p.x;y+=p.y;z+=p.z;}
        return {x:x/points.length,y:y/points.length,z:z/points.length};
    };
    function meshData(pieces, backplate) {
        const values=[];
        function vertex(v,n,p,kind,type,edge){
            values.push(v.x,v.y,v.z,n.x,n.y,n.z,p.center.x,p.center.y,p.center.z,
                kind,type,p.variation,p.phase,p.delay,p.duration,p.edge,p.throw.z,
                p.spin.x,p.spin.y,p.spin.z,p.rimPhase,edge);
        }
        function face(points,n,p,kind,type) {
            if(type===2){
                const center=avg(points);
                for(let i=0;i<points.length;i++){
                    vertex(center,n,p,kind,type,1);
                    vertex(points[i],n,p,kind,type,0);
                    vertex(points[(i+1)%points.length],n,p,kind,type,0);
                }
            }else for(let i=1;i+1<points.length;i++){
                vertex(points[0],n,p,kind,type,1);vertex(points[i],n,p,kind,type,1);vertex(points[i+1],n,p,kind,type,1);
            }
        }
        const zero={x:0,y:0,z:0};
        const backing={center:zero,variation:0,phase:0,delay:0,duration:1,edge:-1,throw:zero,spin:zero,rimPhase:0};
        face(backplate,{x:0,y:0,z:1},backing,3,2);
        const backCount=values.length/STRIDE;
        for(const piece of pieces) {
            const kind=piece.kind==="rim"?2:piece.kind==="core"?1:0;
            for(const f of piece.faces){
                const type=f.type==="cap"?2:f.type==="bevel"?1:0;
                face(f.indices.map(i=>piece.vertices[i]),f.normal,piece,kind,type);
            }
        }
        return {data:new Float32Array(values),backCount,count:values.length/STRIDE};
    }
    const worldMatrix=(yaw,pitch,roll)=>{
        const cy=Math.cos(yaw),sy=Math.sin(yaw),cx=Math.cos(pitch),sx=Math.sin(pitch),cz=Math.cos(roll),sz=Math.sin(roll);
        return [
            cz*cy-sz*sx*sy,sz*cy+cz*sx*sy,-cx*sy,-sz*cx,cz*cx,sx,
            cz*sy+sz*sx*cy,sz*sy-cz*sx*cy,cx*cy
        ];
    };

    function create(canvas,pieces,backplate) {
        const opts={alpha:true,depth:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:false,powerPreference:"high-performance"};
        let gl;
        try{gl=canvas.getContext("webgl",opts)||canvas.getContext("experimental-webgl",opts);}catch{return null;}
        if(!gl)return null;
        const mesh=meshData(pieces,backplate);
        let ready=false,program=null,buffer=null,uniforms=null;
        let lastSize="",destroyed=false;
        function compile(type,source){
            const shader=gl.createShader(type);
            gl.shaderSource(shader,source);gl.compileShader(shader);
            if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
                const log=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error(log);
            }
            return shader;
        }
        function initialize(){
            ready=false;
            const vs=compile(gl.VERTEX_SHADER,VERTEX),fs=compile(gl.FRAGMENT_SHADER,FRAGMENT);
            program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
            gl.deleteShader(vs);gl.deleteShader(fs);
            if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
            buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh.data,gl.STATIC_DRAW);
            gl.useProgram(program);
            for(const [name,size,offset] of ATTRIBUTES){
                const location=gl.getAttribLocation(program,name);
                if(location<0)continue;
                gl.enableVertexAttribArray(location);
                gl.vertexAttribPointer(location,size,gl.FLOAT,false,STRIDE*4,offset*4);
            }
            uniforms={};
            for(const name of ["uViewport","uCenter","uOrigin","uSize","uScale","uHover","uTime","uFxTime","uAssembly","uWorld"]){
                uniforms[name]=gl.getUniformLocation(program,name);
            }
            gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
            gl.clearColor(0,0,0,0);gl.clearDepth(1);
            lastSize="";ready=true;
        }
        function contextLost(event){event.preventDefault();ready=false;canvas.style.visibility="hidden";}
        function contextRestored(){if(!destroyed)try{initialize();}catch{ready=false;}}
        canvas.addEventListener("webglcontextlost",contextLost);
        canvas.addEventListener("webglcontextrestored",contextRestored);
        try{initialize();}catch{
            canvas.removeEventListener("webglcontextlost",contextLost);canvas.removeEventListener("webglcontextrestored",contextRestored);
            try{if(buffer)gl.deleteBuffer(buffer);if(program)gl.deleteProgram(program);}catch{}
            return null;
        }

        function draw(state) {
            if(!ready||destroyed||gl.isContextLost())return false;
            const {width,height,centerX,centerY,shieldWidth,shieldHeight,scalePx,time,assembly,pose,ratio}=state;
            // The assembly uses the entire viewport; the settled shield uses a smaller surface.
            const cropped=time>3.3;
            const x=cropped?Math.max(0,Math.floor(centerX-shieldWidth*.5-38)):0;
            const y=cropped?Math.max(0,Math.floor(centerY-shieldHeight*.55-42)):0;
            const right=cropped?Math.min(width,Math.ceil(centerX+shieldWidth*.5+38)):width;
            const bottom=cropped?Math.min(height,Math.ceil(centerY+shieldHeight*.55+42)):height;
            const w=Math.max(1,right-x),h=Math.max(1,bottom-y);
            const pw=Math.max(1,Math.round(w*ratio)),ph=Math.max(1,Math.round(h*ratio));
            const sizeKey=[x,y,w,h,pw,ph].join(",");
            if(sizeKey!==lastSize){
                Object.assign(canvas.style,{left:x+"px",top:y+"px",width:w+"px",height:h+"px",right:"auto",bottom:"auto"});
                if(canvas.width!==pw)canvas.width=pw;if(canvas.height!==ph)canvas.height=ph;
                gl.viewport(0,0,pw,ph);lastSize=sizeKey;
            }
            canvas.style.visibility="visible";
            gl.useProgram(program);
            gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
            gl.uniform2f(uniforms.uViewport,width,height);
            gl.uniform2f(uniforms.uCenter,centerX,centerY);
            gl.uniform2f(uniforms.uOrigin,x,y);
            gl.uniform2f(uniforms.uSize,w,h);
            gl.uniform1f(uniforms.uScale,scalePx);
            gl.uniform1f(uniforms.uHover,pose.hover);
            gl.uniform1f(uniforms.uTime,time);
            gl.uniform1f(uniforms.uFxTime,time%120);
            gl.uniform1f(uniforms.uAssembly,assembly);
            gl.uniformMatrix3fv(uniforms.uWorld,false,worldMatrix(pose.yaw,pose.pitch,pose.roll));
            gl.drawArrays(gl.TRIANGLES,0,mesh.count);
            return true;
        }
        function hide(){canvas.style.visibility="hidden";}
        return {draw,hide,get ready(){return ready&&!destroyed&&!gl.isContextLost();},get vertexCount(){return mesh.count;}};
    }
    window.A1QHexaGPU={create};
})();
