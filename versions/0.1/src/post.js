import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export function createPost(renderer, scene, camera) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.65, 0.9));
  composer.addPass(new OutputPass());
  const fxaa = new FXAAPass();
  fxaa.enabled = false;
  composer.addPass(fxaa);
  // After tone mapping: teal shadows, amber highlights, vignette, grain.
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uS: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uT,uS;
      void main(){
        vec3 c=texture2D(tDiffuse,vUv).rgb; float l=dot(c,vec3(.299,.587,.114));
        c+=vec3(-.012,.008,.016)*(1.-smoothstep(0.,.45,l));
        c*=mix(vec3(1.),vec3(1.05,1.,.91),smoothstep(.35,.95,l));
        c=mix(c,c*c*(3.-2.*c),.28);
        c=mix(c,vec3(l)*vec3(.4,.85,1.),uS*.55);
        vec2 q=vUv-.5; c*=1.-dot(q,q)*.85;
        c+=(fract(sin(dot(gl_FragCoord.xy+uT*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.022;
        gl_FragColor=vec4(c,1.);
      }`,
  });
  composer.addPass(grade);
  return {
    /** MSAA costs about as much as the whole scene on integrated GPUs; FXAA is nearly free. */
    useCheapAA() {
      fxaa.enabled = true;
      for (const t of [composer.renderTarget1, composer.renderTarget2]) { t.samples = 0; t.dispose(); }
    },
    resize(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); },
    render(t, sensors) { grade.uniforms.uT.value = t % 10; grade.uniforms.uS.value = sensors; composer.render(); },
  };
}
