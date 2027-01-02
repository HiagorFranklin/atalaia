import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { geoContains, geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo';
import { calorDoPais, COR, costa, divisas, FAROL, formaPorIso, isoPorNumero, paises, porIso, terras } from './geo.js';
import { lugarGeo } from './mapa.js';

const RAIO = 1;
const DISTANCIA = 3.35;
const MAX_ARCOS = 36;
const MAX_ONDAS = 48;
const MAX_PONTOS = 6000;

const posicao = (lat, lon, r = RAIO) => {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const teta = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(teta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(teta));
};

/** Desenha o mapa que cobre a esfera. */
function desenharMapa(ctx, selecionado, contagens) {
  const { width: w, height: h } = ctx.canvas;
  const caminho = geoPath(geoEquirectangular().scale(w / (2 * Math.PI)).translate([w / 2, h / 2]), ctx);
  const tracar = (forma, cor, largura) => {
    ctx.beginPath(); caminho(forma); ctx.strokeStyle = cor; ctx.lineWidth = largura; ctx.stroke();
  };
  const u = w / 4096;
  ctx.lineJoin = 'round';
  ctx.fillStyle = COR.mar;
  ctx.fillRect(0, 0, w, h);
  tracar(geoGraticule10(), COR.grade, 1.5 * u);
  ctx.fillStyle = COR.terra;
  for (const f of terras) { ctx.beginPath(); caminho(f); ctx.fill(); }
  const max = Math.max(1, ...contagens.values());
  for (const [iso, n] of contagens) { const f = formaPorIso.get(iso); if (f) { ctx.beginPath(); caminho(f); ctx.fillStyle = calorDoPais(n, max); ctx.fill(); } }
  tracar(costa, COR.aura, 22 * u); tracar(costa, COR.aura, 11 * u);
  tracar(divisas, COR.divisa, 1.8 * u);
  tracar(costa, COR.costa, 2.4 * u);
  const br = formaPorIso.get('BR');
  if (br) tracar(br, COR.destaque, 3 * u);
  const sel = formaPorIso.get(selecionado);
  if (sel) { ctx.beginPath(); caminho(sel); ctx.fillStyle = COR.escolhido; ctx.fill(); ctx.strokeStyle = COR.destaque; ctx.lineWidth = 4 * u; ctx.stroke(); }
}

// Ângulo de cada lugar visto da torre; a luz gira no sentido do relógio, como no mapa.
const LUZ_DO_FAROL = `
  uniform float uAng; uniform vec3 uTorre, uLeste, uNorte;
  float atraso(vec3 p){ return mod(uAng - atan(-dot(p, uNorte), dot(p, uLeste)), 6.2831853); }`;
const VERTICE = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }';
const materialArco = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uT: { value: 0 }, uBase: { value: 0 }, uCor: { value: new THREE.Color(COR.caso) } },
  vertexShader: VERTICE,
  fragmentShader: `varying vec2 vUv; uniform float uT, uBase; uniform vec3 uCor;
    void main(){ float d = uT - vUv.x; float a = d > 0. ? exp(-d * 3.6) : 0.;
      gl_FragColor = vec4(mix(uCor, vec3(1.), smoothstep(.9, 1., a)), max(a, uBase));
      #include <colorspace_fragment>
    }`,
});

function geometriaArco(de, para) {
  const a = posicao(de.lat, de.lon).normalize();
  const b = posicao(para.lat, para.lon).normalize();
  const angulo = a.angleTo(b);
  const alto = 0.05 + 0.42 * (angulo / Math.PI);
  const eixo = new THREE.Vector3().crossVectors(a, b).normalize();
  if (eixo.lengthSq() < 0.5) eixo.set(0, 1, 0);
  const pontos = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    return a.clone().applyAxisAngle(eixo, angulo * t).multiplyScalar(RAIO + 0.004 + alto * Math.sin(Math.PI * t));
  });
  return { geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pontos), 48, 0.0058, 6), angulo };
}

export function criarGlobo(palco, { aoEscolherPais, reduzido, livre }) {
  const render = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  render.setPixelRatio(Math.min(devicePixelRatio, 2));
  const tela = render.domElement;
  tela.setAttribute('aria-hidden', 'true');
  palco.append(tela);
  const rotulos = document.createElement('div');
  rotulos.className = 'rotulos';
  rotulos.setAttribute('aria-hidden', 'true');
  palco.append(rotulos);

  const cena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 20);
  camera.position.copy(posicao(14, -44, DISTANCIA));

  const controle = new OrbitControls(camera, tela);
  Object.assign(controle, {
    enableDamping: true, dampingFactor: 0.07, enablePan: false, enableZoom: false,
    rotateSpeed: 0.55, minPolarAngle: 0.35, maxPolarAngle: Math.PI - 0.35,
    autoRotate: !reduzido, autoRotateSpeed: 0.35,
  });
  tela.style.touchAction = 'pan-y'; // no celular, arrastar na vertical rola a página

  // Mapa
  const quadro = document.createElement('canvas');
  quadro.width = Math.min(render.capabilities.maxTextureSize, innerWidth < 700 ? 2048 : 4096);
  quadro.height = quadro.width / 2;
  const ctx = quadro.getContext('2d');
  let contagemAtual = new Map();
  desenharMapa(ctx, null, contagemAtual);
  const textura = new THREE.CanvasTexture(quadro);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.anisotropy = render.capabilities.getMaxAnisotropy();
  const esfera = new THREE.Mesh(new THREE.SphereGeometry(RAIO, 96, 64), new THREE.MeshBasicMaterial({ map: textura }));
  cena.add(esfera);

  // Borda: escurece o limbo e dá volume sem esconder o mapa
  cena.add(new THREE.Mesh(new THREE.SphereGeometry(RAIO * 1.002, 96, 64), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uCor: { value: new THREE.Color(COR.fundo) } },
    vertexShader: 'varying vec3 vN, vV; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec3 vN, vV; uniform vec3 uCor; void main(){ float f = 1. - max(dot(vN, vV), 0.);
      gl_FragColor = vec4(uCor, smoothstep(.55, 1., f) * .6);
      #include <colorspace_fragment>
    }`,
  })));

  // Atmosfera: brilho que some com a distância da borda do planeta
  cena.add(new THREE.Mesh(new THREE.SphereGeometry(RAIO * 1.3, 64, 48), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, uniforms: { uCor: { value: new THREE.Color('#1fa9cf') } },
    vertexShader: 'varying vec3 vP, vC; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); vP = p.xyz; vC = (modelViewMatrix * vec4(0.,0.,0.,1.)).xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec3 vP, vC; uniform vec3 uCor; void main(){ float d = length(cross(normalize(vP), vC));
      float a = pow(1. - clamp((d - .985) / .2, 0., 1.), 3.) * .75;
      gl_FragColor = vec4(uCor, a);
      #include <colorspace_fragment>
    }`,
  })));

  // Estrelas ao fundo, só cenário
  const ceu = new Float32Array(1100 * 3);
  for (let i = 0; i < 1100; i++) {
    const z = Math.random() * 2 - 1; const a = Math.random() * 2 * Math.PI; const s = Math.sqrt(1 - z * z);
    ceu.set([9 * s * Math.cos(a), 9 * z, 9 * s * Math.sin(a)], i * 3);
  }
  const geoCeu = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(ceu, 3));
  cena.add(new THREE.Points(geoCeu, new THREE.PointsMaterial({ color: COR.papel, size: 1.5 * render.getPixelRatio(), sizeAttenuation: false, transparent: true, opacity: 0.45, depthWrite: false })));

  // Farol: a luz varre a superfície a partir da torre e acende os casos por onde passa
  const torre = posicao(FAROL.lat, FAROL.lon).normalize();
  const leste = new THREE.Vector3(0, 1, 0).cross(torre).normalize();
  const luz = { uAng: { value: -1 }, uTorre: { value: torre }, uLeste: { value: leste }, uNorte: { value: torre.clone().cross(leste) }, uLigado: { value: reduzido ? 0 : 1 } };
  cena.add(new THREE.Mesh(new THREE.SphereGeometry(RAIO * 1.003, 96, 64), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...luz, uCor: { value: new THREE.Color(COR.destaque) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; uniform vec3 uCor; uniform float uLigado; ${LUZ_DO_FAROL}
      void main(){ vec3 p = normalize(vP); float d = atraso(p); float perto = dot(p, uTorre);
        float a = (exp(-d * 3.4) * .3 + exp(-d * 60.) * .35) * smoothstep(-.9, .5, perto);
        a += smoothstep(.9991, 1., perto) * .9;
        gl_FragColor = vec4(uCor, a * uLigado);
        #include <colorspace_fragment>
      }`,
  })));

  // Um ponto de luz por caso
  const geoPontos = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_PONTOS * 3), 3))
    .setAttribute('aNovo', new THREE.BufferAttribute(new Float32Array(MAX_PONTOS), 1));
  geoPontos.setDrawRange(0, 0);
  const matPontos = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...luz, uTam: { value: 1 }, uCaso: { value: new THREE.Color(COR.caso) }, uNovo: { value: new THREE.Color(COR.recente) } },
    vertexShader: `attribute float aNovo; uniform float uTam, uLigado; uniform vec3 uCaso, uNovo; varying vec4 vCor; ${LUZ_DO_FAROL}
      void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); float aceso = exp(-atraso(normalize(position)) * mix(2.6, 1.5, aNovo)) * uLigado;
        vCor = vec4(mix(uCaso, uNovo, aNovo), min(1., .5 + .2 * aNovo + aceso));
        gl_PointSize = uTam * (1. + .7 * aNovo) * (1. + .9 * aceso) / -p.z; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec4 vCor; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard;
      float a = pow(1. - r, 2.2); gl_FragColor = vec4(mix(vCor.rgb, vec3(1., .93, .78), smoothstep(.55, 1., a)), a * vCor.a);
      #include <colorspace_fragment>
    }`,
  });
  const nuvem = new THREE.Points(geoPontos, matPontos);
  nuvem.frustumCulled = false;
  cena.add(nuvem);
  const mostrarPontos = (casos) => {
    const pos = geoPontos.attributes.position; const novo = geoPontos.attributes.aNovo;
    let n = 0;
    for (const c of casos) {
      const g = lugarGeo(c); if (!g || n >= MAX_PONTOS) continue;
      const p = posicao(g[1], g[0], RAIO * 1.005);
      pos.setXYZ(n, p.x, p.y, p.z); novo.setX(n, Date.now() - c.t < 86_400_000 ? 1 : 0); n++;
    }
    pos.needsUpdate = true; novo.needsUpdate = true;
    geoPontos.setDrawRange(0, n);
  };

  // Colunas por país
  const geoColuna = new THREE.CylinderGeometry(0.0055, 0.0095, 1, 10).translate(0, 0.5, 0);
  // Escura na base e clara na ponta, como ferro em brasa
  const tons = Float32Array.from({ length: geoColuna.attributes.position.count * 3 }, (_, i) => 0.28 + 1.1 * geoColuna.attributes.position.getY(Math.floor(i / 3)));
  geoColuna.setAttribute('color', new THREE.BufferAttribute(tons, 3));
  const colunas = new THREE.InstancedMesh(geoColuna, new THREE.MeshBasicMaterial({ vertexColors: true }), paises.length);
  colunas.frustumCulled = false;
  cena.add(colunas);
  const alvo = new Float32Array(paises.length);
  const altura = new Float32Array(paises.length);
  const bases = paises.map((p) => posicao(p.lat, p.lon));
  const giros = bases.map((b) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().normalize()));
  const indice = new Map(paises.map((p, i) => [p.iso, i]));
  const corCaso = new THREE.Color(COR.caso);
  const corDestaque = new THREE.Color(COR.destaque);
  let selecionado = null;
  const pintarColunas = () => {
    paises.forEach((p, i) => colunas.setColorAt(i, p.iso === 'BR' || p.iso === selecionado ? corDestaque : corCaso));
    colunas.instanceColor.needsUpdate = true;
  };
  pintarColunas();

  // Ondas de chegada (reaproveitadas)
  const geoOnda = new THREE.RingGeometry(0.86, 1, 40);
  const ondas = Array.from({ length: MAX_ONDAS }, () => {
    const m = new THREE.Mesh(geoOnda, new THREE.MeshBasicMaterial({ color: COR.caso, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    m.visible = false; m.userData.inicio = 0; cena.add(m); return m;
  });
  let proximaOnda = 0;
  const pulsar = (iso) => { const i = indice.get(iso); if (i != null) ondaEm(bases[i], iso === 'BR' ? corDestaque : corCaso); };
  const ondaEm = (lugar, cor, tamanho = 1, espera = 0) => {
    if (reduzido) return;
    const m = ondas[proximaOnda++ % MAX_ONDAS];
    const fora = lugar.clone().normalize();
    m.position.copy(fora).multiplyScalar(1.006);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), fora);
    m.material.color.copy(cor);
    m.userData.inicio = performance.now() + espera; m.userData.tamanho = tamanho;
    m.visible = true; m.scale.setScalar(0.0001);
  };

  // Caso da vez: ondas no lugar dele e o nome ao lado
  const anuncio = document.createElement('b');
  anuncio.className = 'anuncio'; anuncio.style.opacity = 0;
  rotulos.append(anuncio);
  let daVez = null;
  const anunciar = (caso, texto, dura, nova) => {
    const g = lugarGeo(caso); if (!g || reduzido) return;
    const lugar = posicao(g[1], g[0]);
    daVez = { lugar, fim: performance.now() + dura * 0.94, com: Boolean(texto) };
    anuncio.textContent = texto ?? ''; anuncio.classList.toggle('nova', Boolean(nova));
    const cor = new THREE.Color(nova ? COR.destaque : COR.recente);
    for (let i = 0; i < (nova ? 5 : 2); i++) ondaEm(lugar, cor, nova ? 2.6 : 1.5, i * 380);
  };

  // Traços entre vítimas seguidas do mesmo grupo
  const vivos = [];
  const descartar = (m) => { cena.remove(m); m.geometry.dispose(); m.material.dispose(); };
  const disparar = (de, para) => {
    const a = porIso.get(de); const b = porIso.get(para);
    if (!a || !b || a === b || reduzido || vivos.length >= MAX_ARCOS) return;
    const { geo, angulo } = geometriaArco(a, b);
    const m = new THREE.Mesh(geo, materialArco());
    m.material.uniforms.uCor.value.set(COR.traco);
    m.userData = { inicio: performance.now(), dura: 900 + angulo * 700, para, chegou: false };
    cena.add(m); vivos.push(m);
  };
  let rastros = [];
  const mostrarRastro = (pares) => {
    rastros.forEach(descartar);
    rastros = pares.filter(([a, b]) => porIso.has(a) && porIso.has(b) && a !== b).map(([a, b]) => {
      const m = new THREE.Mesh(geometriaArco(porIso.get(a), porIso.get(b)).geo, materialArco());
      m.material.uniforms.uBase.value = 0.3;
      m.material.uniforms.uT.value = -1;
      cena.add(m); return m;
    });
  };

  // Rótulos dos países com mais casos
  let etiquetas = [];
  const mostrarContagens = (contagens, nomear) => {
    const max = Math.max(1, ...contagens.values());
    paises.forEach((p, i) => {
      const n = contagens.get(p.iso) ?? 0;
      alvo[i] = n ? 0.03 + 0.42 * Math.sqrt(n / max) : 0;
    });
    const nomes = [...contagens].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([iso]) => iso);
    for (const extra of ['BR', selecionado]) if (extra && contagens.has(extra)) nomes.unshift(extra);
    const lista = [...new Set(nomes)];
    // Cada país tem a própria etiqueta: reaproveitar trocaria o nome de uma que ainda está sumindo.
    etiquetas.filter((e) => !lista.includes(e.iso)).forEach((e) => e.el.remove());
    etiquetas = lista.map((iso) => {
      let e = etiquetas.find((x) => x.iso === iso);
      if (!e) { e = { iso, el: document.createElement('span') }; e.el.style.opacity = 0; rotulos.append(e.el); }
      e.el.textContent = `${nomear(iso)} ${contagens.get(iso).toLocaleString('pt-BR')}`;
      e.el.classList.toggle('destaque', iso === 'BR' || iso === selecionado);
      return e;
    });
  };

  let viagem = null;
  const focar = (iso) => {
    const p = porIso.get(iso);
    if (!p) return;
    controle.autoRotate = false;
    const fim = posicao(THREE.MathUtils.clamp(p.lat, -50, 55), p.lon).normalize();
    if (reduzido) { camera.position.copy(fim.multiplyScalar(camera.position.length())); return; }
    viagem = { de: camera.position.clone().normalize(), ate: fim, inicio: performance.now() };
  };
  let distancia = DISTANCIA;
  const aproximar = (fator) => { distancia = THREE.MathUtils.clamp(distancia * fator, 1.7, 4.4); };

  controle.addEventListener('start', () => { viagem = null; controle.autoRotate = false; });

  // Clique (sem arrastar) escolhe o país
  const raio = new THREE.Raycaster();
  let apertou = null;
  const paisEm = (ev) => {
    const r = tela.getBoundingClientRect();
    raio.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2), camera);
    const toque = raio.intersectObject(esfera)[0];
    if (!toque) return null;
    const { x, y, z } = toque.point.normalize();
    let lon = THREE.MathUtils.radToDeg(Math.atan2(z, -x)) - 180;
    if (lon < -180) lon += 360;
    const lat = THREE.MathUtils.radToDeg(Math.asin(y));
    const f = terras.find((t) => geoContains(t, [lon, lat]));
    return f ? isoPorNumero.get(f.id) ?? null : null;
  };
  tela.addEventListener('pointerdown', (e) => { apertou = [e.clientX, e.clientY]; });
  tela.addEventListener('pointerup', (e) => {
    if (!apertou || Math.hypot(e.clientX - apertou[0], e.clientY - apertou[1]) > 6) return;
    const iso = paisEm(e);
    if (iso) aoEscolherPais(iso);
  });

  const medir = () => {
    const { clientWidth: w, clientHeight: h } = palco;
    if (!w || !h) return;
    render.setSize(w, h, false);
    const sala = livre();
    matPontos.uniforms.uTam.value = 0.062 * Math.min(sala.w, sala.h) * render.getPixelRatio();
    camera.aspect = w / h;
    // O globo ocupa a área livre entre os painéis.
    const a = livre();
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(21)) * (h / Math.min(a.w, a.h))));
    camera.setViewOffset(w, h, w / 2 - (a.x + a.w / 2), h / 2 - (a.y + a.h / 2), w, h);
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(medir).observe(palco);
  medir();

  const matriz = new THREE.Matrix4();
  const escala = new THREE.Vector3();
  const v = new THREE.Vector3();
  const eixoCam = new THREE.Vector3();
  const desenharRotulos = () => {
    const { clientWidth: w, clientHeight: h } = palco;
    eixoCam.copy(camera.position).normalize();
    const area = livre();
    const limite = 1 / camera.position.length() + 0.12;
    const usados = [];
    for (const { el, iso } of etiquetas) {
      const i = indice.get(iso);
      let mostrar = i != null && v.copy(bases[i]).normalize().dot(eixoCam) > limite;
      if (mostrar) {
        v.copy(bases[i]).multiplyScalar(1 + altura[i] + 0.03).project(camera);
        const meio = el.offsetWidth / 2 + 6;
        const x = THREE.MathUtils.clamp((v.x * 0.5 + 0.5) * w, area.x + meio, area.x + area.w - meio); const y = (0.5 - v.y * 0.5) * h;
        mostrar = y > area.y + 18 && y < area.y + area.h && !usados.some(([a, b]) => Math.abs(a - x) < 104 && Math.abs(b - y) < 22);
        if (mostrar) { usados.push([x, y]); el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`; }
      }
      el.style.opacity = mostrar ? 1 : 0;
    }
  };

  const desenharAnuncio = (hora) => {
    let mostrar = daVez?.com && hora < daVez.fim;
    if (mostrar) {
      const { clientWidth: w, clientHeight: h } = palco; const area = livre();
      mostrar = v.copy(daVez.lugar).dot(eixoCam) > 1 / camera.position.length() + 0.04;
      v.copy(daVez.lugar).multiplyScalar(1.01).project(camera);
      const meio = anuncio.offsetWidth / 2;
      const x = THREE.MathUtils.clamp((v.x * 0.5 + 0.5) * w, area.x + meio, area.x + area.w - meio); const y = (0.5 - v.y * 0.5) * h - 16;
      if (mostrar) anuncio.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    anuncio.style.opacity = mostrar ? 1 : 0;
  };

  let parado = false; let giro = 0;
  let visivel = true;
  let antes = performance.now();
  const quadroAQuadro = (agora) => {
    const dt = Math.min(0.1, (agora - antes) / 1000);
    antes = agora;
    if (viagem) {
      const t = Math.min(1, (agora - viagem.inicio) / 1100);
      const s = t * t * (3 - 2 * t);
      camera.position.copy(viagem.de).lerp(viagem.ate, s).normalize().multiplyScalar(distancia);
      if (t === 1) viagem = null;
    } else {
      const d = camera.position.length();
      camera.position.setLength(d + (distancia - d) * Math.min(1, dt * 6));
    }
    controle.update(dt);
    if (!parado) giro += dt;
    luz.uAng.value = ((giro * 1000) / FAROL.volta) * 2 * Math.PI;
    for (let i = 0; i < paises.length; i++) {
      altura[i] = reduzido ? alvo[i] : altura[i] + (alvo[i] - altura[i]) * Math.min(1, dt * 5);
      const a = altura[i] < 0.002 ? 0 : 1;
      matriz.compose(bases[i], giros[i], escala.set(a, a * altura[i], a));
      colunas.setMatrixAt(i, matriz);
    }
    colunas.instanceMatrix.needsUpdate = true;
    for (let i = vivos.length - 1; i >= 0; i--) {
      const m = vivos[i]; const t = (agora - m.userData.inicio) / m.userData.dura;
      m.material.uniforms.uT.value = t;
      if (t >= 1 && !m.userData.chegou) { m.userData.chegou = true; pulsar(m.userData.para); }
      if (t > 2.1) { descartar(m); vivos.splice(i, 1); }
    }
    for (const m of ondas) {
      if (!m.visible) continue;
      const t = (agora - m.userData.inicio) / 1100;
      if (t < 0) continue;
      if (t >= 1) { m.visible = false; continue; }
      m.scale.setScalar((0.012 + 0.075 * (1 - (1 - t) ** 3)) * m.userData.tamanho);
      m.material.opacity = 1 - t;
    }
    render.render(cena, camera);
    desenharRotulos();
    desenharAnuncio(agora);
  };
  const ligar = () => render.setAnimationLoop(visivel ? quadroAQuadro : null);
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; antes = performance.now(); ligar(); }).observe(palco);
  ligar();

  // Repintar o mapa da esfera é pesado: espera os dados pararem de mudar
  let repintura = 0;
  const repintar = (espera) => {
    clearTimeout(repintura);
    repintura = setTimeout(() => { desenharMapa(ctx, selecionado, contagemAtual); textura.needsUpdate = true; }, espera);
  };

  return {
    mostrar(casos, contagens, nomear) {
      const mudou = contagens.size !== contagemAtual.size || [...contagens].some(([iso, n]) => contagemAtual.get(iso) !== n);
      contagemAtual = contagens;
      mostrarContagens(contagens, nomear); mostrarPontos(casos);
      if (mudou) repintar(650);
    },
    pausar(sim) { parado = sim; controle.autoRotate = !sim && !reduzido; },
    recentrar() { distancia = DISTANCIA; },
    mostrarRastro, disparar, pulsar, focar, aproximar,
    anunciar,
    selecionar(iso) {
      if (iso === selecionado) return;
      selecionado = iso;
      repintar(0);
      pintarColunas();
    },
    get visivel() { return visivel && !document.hidden; },
  };
}
