import * as THREE from 'three';
import { SphericalTerrainGenerator } from './SphericalTerrain.js';

/** A deliberately small, predictable renderer foundation. No physics or weather
 * systems are allowed to affect scene creation or the initial camera framing. */
export class EnvironmentRuntime {
  constructor({ worldData = null, waterConfig = {}, chunkCache = null } = {}) {
    this.worldData = worldData;
    this.waterConfig = waterConfig;
    this.host = document.getElementById('environment-canvas');
    if (!this.host) throw new Error('Environment canvas host is missing.');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9eb5c2);
    this.scene.fog = null;
    this.camera = new THREE.PerspectiveCamera(55, 1, .1, 260000);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.host.replaceChildren(this.renderer.domElement);

    this.terrain = new SphericalTerrainGenerator(this.scene, chunkCache);
    this.hemisphere = new THREE.HemisphereLight(0xdceaf2, 0x56604e, 1.8);
    this.scene.add(this.hemisphere);
    this.sun = new THREE.DirectionalLight(0xffe4bd, 2.8);
    this.sun.position.set(-180, 260, 130);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -360;
    this.sun.shadow.camera.right = 360;
    this.sun.shadow.camera.top = 360;
    this.sun.shadow.camera.bottom = -360;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.moonlight = new THREE.DirectionalLight(0xdce6ff, 0);
    this.moonlight.position.set(0, 5000, 0);
    this.moonlight.target.position.set(0, 0, 0);
    this.moonlight.castShadow = false;
    this.scene.add(this.moonlight, this.moonlight.target);

    this.createSky();
    this.createWeatherSystem();
    this.reflectionTarget = new THREE.WebGLCubeRenderTarget(512, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType
    });
    this.reflectionCamera = new THREE.CubeCamera(0.1, 300000, this.reflectionTarget);
    this.reflectionElapsed = 0;
    this.dayTime = 14;
    this.timePlaying = true;
    this.timeSpeed = 1;
    this.underwater = false;
    this.target = new THREE.Vector3(0, 5, 0);
    this.distance = 230;
    this.yaw = 0;
    this.pitch = .48;
    this.drag = null;
    this.keys = new Set();
    this.lastFrameTime = performance.now();
    this.frameSamples = [];
    this.lastStatsUpdate = 0;
    this.disposed = false;
    this.timer = new THREE.Timer();

    this.grounded = false;
    this.actor = null;
    this.generate();
    this.focusBeacon();
    this.bindControls();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.host);
    this.resize();
    this.animate();
  }

  createSky() {
    this.skyColor = new THREE.Color(0x8fb6d0);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(250000, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false,
        uniforms: { uTop: { value: new THREE.Color(0x285b91) }, uHorizon: { value: new THREE.Color(0xb8d1d9) }, uNight: { value: 0 }, uAtmosphere: { value: 1 }, uDenseAtmosphere: { value: 0 }, uSkyEnergy: { value: 0.8 }, uSunElevation: { value: 0.5 }, uStarTint: { value: new THREE.Color(1, 0.92, 0.78) }, uCompositionTint: { value: new THREE.Color(0.72, 0.84, 1.0) }, uMoonlight: { value: 0 } },
        vertexShader: `varying vec3 vDirection; void main(){ vDirection=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `varying vec3 vDirection; uniform vec3 uTop; uniform vec3 uHorizon; uniform float uNight; uniform float uAtmosphere; uniform float uDenseAtmosphere; uniform float uSkyEnergy; uniform float uSunElevation; uniform vec3 uStarTint; uniform vec3 uCompositionTint; uniform float uMoonlight;
          void main(){
            float h=clamp(vDirection.y*0.72+0.28,0.0,1.0);
            // A deliberately composition-neutral atmospheric approximation:
            // stellar spectrum supplies the illuminant; Rayleigh-like weighting
            // biases shorter wavelengths without assuming an Earth atmosphere.
            vec3 spectralScatter=normalize(max(uStarTint,vec3(0.001))) * vec3(0.72,0.92,1.28);
            spectralScatter=clamp(spectralScatter,vec3(0.0),vec3(1.0));
            // Seeded gas-mixture estimates tint the scattering response. This
            // remains a visual approximation, not a molecular radiative model.
            spectralScatter=mix(spectralScatter,uCompositionTint,0.52);
            vec3 horizonTint=mix(vec3(0.72,0.68,0.62)*uCompositionTint,spectralScatter,0.58);
            vec3 zenithTint=mix(vec3(0.18,0.22,0.30)*uCompositionTint,spectralScatter,0.82);
            float twilight=exp(-abs(uSunElevation)/0.16) * (1.0-smoothstep(0.12,0.55,uAtmosphere));
            vec3 dayGradient=mix(horizonTint,zenithTint,pow(h,0.62));
            vec3 twilightGradient=mix(horizonTint*1.35,zenithTint*0.42,pow(h,0.55));
            vec3 nightGradient=mix(vec3(0.004,0.006,0.012),vec3(0.008,0.012,0.024),pow(h,0.7));
            nightGradient += uStarTint * vec3(0.012,0.015,0.022) * clamp(uMoonlight,0.0,0.2);
            vec3 atmospheric=mix(dayGradient,nightGradient,uNight);
            atmospheric=mix(atmospheric,twilightGradient,twilight*(1.0-uNight));
            float energy=clamp(uSkyEnergy,0.0,1.4);
            atmospheric*=energy;
            vec3 denseHaze=mix(vec3(0.22,0.20,0.18),vec3(0.34,0.31,0.27),pow(h,0.22))*energy;
            atmospheric=mix(atmospheric,denseHaze,uDenseAtmosphere);
            vec3 vacuum=mix(vec3(0.001,0.002,0.006),vec3(0.003,0.006,0.016),pow(h,0.7));
            gl_FragColor=vec4(mix(vacuum,atmospheric,uAtmosphere),1.0);
          }`
      }));
    this.sky.name = 'CORE_Atmospheric_Sky';
    this.scene.add(this.sky);
    const sunGeometry = new THREE.SphereGeometry(85, 24, 16);
    this.sunDisc = new THREE.Mesh(sunGeometry, new THREE.MeshBasicMaterial({ color: 0xffedc2, fog: false }));
    this.sunDisc.name = 'CORE_Sun_Disc';
    this.sunDisc.renderOrder = 10;
    this.scene.add(this.sunDisc);
    const starPositions = [];
    let state = 2463534242;
    for (let i = 0; i < 2200; i++) {
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      const y = ((state >>> 0) / 4294967295) * 2 - 1;
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      const a = ((state >>> 0) / 4294967295) * Math.PI * 2;
      const radius = 245000;
      const horizontal = Math.sqrt(Math.max(0, 1 - y * y));
      starPositions.push(Math.cos(a) * horizontal * radius, y * radius, Math.sin(a) * horizontal * radius);
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    this.stars = new THREE.Points(starGeometry, new THREE.ShaderMaterial({
      transparent: false, depthWrite: false, depthTest: false, fog: false,
      uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color(0xdce8ff) } },
      vertexShader: `varying float vSkyHeight;
        void main() {
          vSkyHeight = position.y;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = 2.0;
        }`,
      fragmentShader: `uniform float uOpacity; uniform vec3 uColor; varying float vSkyHeight;
        void main() {
          if (vSkyHeight < 0.0) discard;
          float radius = length(gl_PointCoord - vec2(0.5));
          float core = 1.0 - smoothstep(0.12, 0.34, radius);
          float halo = 1.0 - smoothstep(0.22, 0.50, radius);
          float alpha = max(core, halo * 0.22) * uOpacity;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(uColor * alpha, 1.0);
        }`
    }));
    this.stars.name = 'CORE_Starfield';
    // Draw the starfield as a non-blended background layer. Celestial discs
    // are rendered afterward, so they physically cover stars without relying
    // on depth writes from materials that intentionally bypass terrain depth.
    this.stars.renderOrder = 1;
    this.scene.add(this.stars);

    // Seeded cloud shell: a procedural sky-space layer whose coverage, scale,
    // and drift come from the world's climate record. It is a visual baseline,
    // not a claim of fully simulated meteorology.
    const cloudModel = this.worldData?.climate?.parameters?.cloud_model || {};
    this.cloudModel = cloudModel;
    const cloudAltitude = Math.max(250, Number(cloudModel.base_altitude_km || 2.5) * 1000);
    this.cloudAltitudeMetres = cloudAltitude;
    const cloudRadius = Math.max(100000, Number(this.terrain?.planetRadiusMetres || 4000000));
    this.clouds = new THREE.Mesh(
      new THREE.PlaneGeometry(80000, 80000, 128, 128),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        fog: false,
        uniforms: {
          uTime: { value: 0 },
          uCoverage: { value: THREE.MathUtils.clamp(Number(cloudModel.coverage_fraction) || 0, 0, 0.96) },
          uOpticalDepth: { value: THREE.MathUtils.clamp(Number(cloudModel.optical_depth) || 0, 0, 1.5) },
          uWind: { value: new THREE.Vector2(
            Math.cos(THREE.MathUtils.degToRad(Number(cloudModel.wind_direction_degrees) || 0)),
            Math.sin(THREE.MathUtils.degToRad(Number(cloudModel.wind_direction_degrees) || 0))
          ) },
          // Cloud UV spans 80 km with 18 field cells, so this converts
          // physical wind speed (m/s) into matching UV displacement per second.
          uWindSpeed: { value: Math.max(0, Number(cloudModel.wind_speed_kmh) || 0) / 3.6 },
          uSunElevation: { value: 0.2 },
          uStellarEnergy: { value: 1 },
          uMoonlight: { value: 0 },
          uStarColor: { value: new THREE.Color(1, 0.92, 0.78) },
          uPlanetRadius: { value: cloudRadius }
        },
        vertexShader: `varying vec2 vUv;
          uniform float uPlanetRadius;
          void main(){
            vUv=uv;
            vec3 local=position;
            local.z -= dot(local.xy,local.xy)/(2.0*uPlanetRadius);
            gl_Position=projectionMatrix*modelViewMatrix*vec4(local,1.0);
          }`,
        fragmentShader: `varying vec2 vUv;
          uniform float uTime; uniform float uCoverage; uniform float uOpticalDepth;
          uniform vec2 uWind; uniform float uWindSpeed; uniform float uSunElevation; uniform float uStellarEnergy; uniform float uMoonlight; uniform vec3 uStarColor;
          float hash21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
          float noise2(vec2 p){
            vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
            float a=hash21(i), b=hash21(i+vec2(1.0,0.0));
            float c=hash21(i+vec2(0.0,1.0)), d=hash21(i+vec2(1.0,1.0));
            return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
          }
          void main(){
            if(uCoverage<0.015 || uOpticalDepth<0.01) discard;
            vec2 p=vUv*vec2(18.0,18.0);
            p += uWind*(uTime*uWindSpeed*0.000225);
            float field=0.58*noise2(p)+0.27*noise2(p*2.05+7.1)+0.15*noise2(p*4.1-3.7);
            // Empirical inverse-CDF correction measured against this procedural field.
            // At the current 0.649 climate coverage, this maps to threshold 0.4328.
            float threshold=mix(0.91,0.36,uCoverage)-0.1853*uCoverage;
            float cloud=smoothstep(threshold,threshold+0.16,field);
            cloud*=smoothstep(0.015,0.11,uCoverage);
            if(cloud<0.012) discard;
            float daylight=smoothstep(-0.12,0.08,uSunElevation);
            float stellarIllumination=daylight*clamp(uStellarEnergy,0.0,1.0);
            // Reflected moonlight can reveal clouds after sunset. Its strength
            // is supplied by the same physical flux estimate used by terrain.
            float illumination=max(stellarIllumination,clamp(uMoonlight,0.0,0.2));
            if(illumination<0.003) discard;
            vec3 neutralCloud=vec3(0.91,0.93,0.95);
            vec3 subtleStarTint=mix(vec3(1.0),uStarColor,0.16);
            vec3 color=neutralCloud*subtleStarTint*illumination;
            float alpha=cloud*(0.16+0.68*clamp(uOpticalDepth,0.0,1.0))*smoothstep(0.003,0.10,illumination);
            gl_FragColor=vec4(color,alpha);
          }`
      })
    );
    this.clouds.rotation.x = -Math.PI / 2;
    this.clouds.name = 'CORE_Local_Cloud_Deck';
    this.clouds.renderOrder = 3;
    this.scene.add(this.clouds);

    // Render only deterministic moon records supplied by CORE's WorldGenerator.
    this.moonGroup = new THREE.Group();
    this.moonGroup.name = 'CORE_World_Moons';
    this.moonRecords = Array.isArray(this.worldData?.world?.moons) ? this.worldData.world.moons : [];
    this.moons = this.moonRecords.map((record, index) => {
      const planetRadiusKm = Number(this.worldData?.world?.physical?.radius_km || 800);
      const moonRadiusKm = Math.max(1, Number(record.diameter_km || 500) / 2);
      const orbitRadiusKm = Math.max(1, Number(record.orbital_radius_planet_radii || 12) * planetRadiusKm);
      const angularDiameter = 2 * Math.atan(moonRadiusKm / orbitRadiusKm);
      const visualRadius = 245000 * Math.tan(angularDiameter / 2);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(visualRadius, 24, 16),
        new THREE.MeshStandardMaterial({
          color: 0xbfc2c5, roughness: 1, metalness: 0,
          emissive: 0x000000, emissiveIntensity: 0,
          // Terrain depth must occlude the moon once it passes below the
          // local surface. Keep depth writes enabled for later sky objects.
          depthTest: true, depthWrite: true
        })
      );
      mesh.renderOrder = 2;
      mesh.name = 'CORE_' + String(record.name || ('Moon ' + (index + 1))).replace(/[^a-z0-9_-]/gi, '_');
      mesh.userData.moonRecord = record;
      mesh.userData.radiusKm = moonRadiusKm;
      mesh.userData.orbitRadiusKm = orbitRadiusKm;
      this.moonGroup.add(mesh);
      return mesh;
    });
    this.scene.add(this.moonGroup);

    // Consume the same canonical system model used by the celestial workbench.
    const celestial = this.worldData?.celestial || {};
    this.systemStarRecord = celestial.star || this.worldData?.system?.star || {};
    this.systemBodyRecords = Array.isArray(celestial.bodies) ? celestial.bodies : [];
    this.systemBodyGroup = new THREE.Group();
    this.systemBodyGroup.name = 'CORE_System_Bodies';
    this.systemBodies = this.systemBodyRecords
      .filter(record => record && record.id !== this.worldData?.world?.id)
      .map((record, index) => {
        // System bodies use a unit sphere. Their physical apparent radius is
        // applied exactly once in updateSystemBodyPositions(); pre-sizing this
        // geometry as well caused close moons to be magnified twice.
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(1, 24, 16),
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(record.color_hex || '#9aa5ad'),
            roughness: 0.94, metalness: 0, emissive: 0x000000,
            // Use the terrain depth buffer so planets and moons disappear
            // naturally behind the local ground and horizon.
            depthTest: true, depthWrite: true
          })
        );
        mesh.renderOrder = 2;
        mesh.name = 'CORE_System_Body_' + String(record.name || index + 1).replace(/[^a-z0-9_-]/gi, '_');
        const unresolvedPoint = new THREE.Points(
          new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]),
          new THREE.PointsMaterial({ color: new THREE.Color(record.color_hex || '#9aa5ad'), size: 3, sizeAttenuation: false, depthWrite: false })
        );
        unresolvedPoint.name = 'CORE_Unresolved_Body_Point';
        mesh.add(unresolvedPoint);
        mesh.userData.systemBodyRecord = record;
        this.systemBodyGroup.add(mesh);
        return mesh;
      });
    this.scene.add(this.systemBodyGroup);
    // Derive the primary star's visible color from its effective temperature,
    // falling back to a representative temperature for its spectral class.
    this.starColor = this.getStellarColor(this.systemStarRecord);
    this.sunDisc.material.color.copy(this.starColor);
    this.sun.color.copy(this.starColor);
    this.companionRecords = Array.isArray(celestial.companions) ? celestial.companions : [];
    this.companionGroup = new THREE.Group();
    this.companionMeshes = this.companionRecords.map((record, index) => {
      const companionColor = this.getStellarColor(record);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(115, 20, 12),
        new THREE.MeshBasicMaterial({ color: companionColor })
      );
      mesh.name = 'CORE_Companion_Star_' + (index + 1);
      mesh.userData.companionRecord = record;
      this.companionGroup.add(mesh);
      return mesh;
    });
    this.scene.add(this.companionGroup);
    this.orbitalEpochSeconds = 0;
    this.worldOrbitalPhase = this.seedPhase(String(this.worldData?.world?.seed || this.worldData?.world?.id || 'CORE'));
  }

  createWeatherSystem() {
    const count = 1800;
    const positions = new Float32Array(count * 3);
    this.weatherVelocities = new Float32Array(count);
    this.weatherPhases = new Float32Array(count);
    let seed = 0x51f15e;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (random() - 0.5) * 420;
      // Seed the full cloud-to-ground column so precipitation is visible
      // all the way to the surface immediately, while new drops recycle at cloud base.
      positions[i * 3 + 1] = -random() * Math.max(250, Number(this.cloudAltitudeMetres || 2500));
      positions[i * 3 + 2] = (random() - 0.5) * 420;
      this.weatherVelocities[i] = 0.65 + random() * 0.7;
      this.weatherPhases[i] = random() * Math.PI * 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.weatherMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      uniforms: {
        uSnow: { value: 0 }, uOpacity: { value: 0 },
        uWindDirection: { value: new THREE.Vector2(1, 0) },
        uWindSpeed: { value: 0 }, uFallSpeed: { value: 34 },
        uRainTint: { value: new THREE.Color(0xffffff) },
        uSnowTint: { value: new THREE.Color(0xffffff) },
        uRainTintStrength: { value: 0 }, uSnowTintStrength: { value: 0 }
      },
      vertexShader: `uniform float uSnow; uniform vec2 uWindDirection;
        uniform float uWindSpeed; uniform float uFallSpeed;
        varying float vSnow; varying vec2 vRainDirection;
        void main() {
          vSnow = uSnow;
          vec3 worldVelocity = vec3(uWindDirection.x * uWindSpeed * 0.65,
            -uFallSpeed, uWindDirection.y * uWindSpeed * 0.65);
          vec3 viewVelocity = mat3(viewMatrix) * worldVelocity;
          vRainDirection = normalize(vec2(viewVelocity.x, -viewVelocity.y));
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewPosition;
          float windStretch = clamp(uWindSpeed / 180.0, 0.0, 1.0);
          gl_PointSize = mix(3.0, 8.0, windStretch) * (300.0 / max(80.0, -viewPosition.z));
        }`,
      fragmentShader: `uniform float uOpacity; uniform vec3 uRainTint; uniform vec3 uSnowTint;
        uniform float uRainTintStrength; uniform float uSnowTintStrength;
        varying float vSnow; varying vec2 vRainDirection;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float alpha;
          if (vSnow > 0.5) {
            float r = length(p);
            alpha = 1.0 - smoothstep(0.22, 0.5, r);
          } else {
            vec2 direction = length(vRainDirection) > 0.001 ? normalize(vRainDirection) : vec2(0.0, -1.0);
            float along = dot(p, direction);
            float across = dot(p, vec2(-direction.y, direction.x));
            alpha = step(abs(across), 0.13) * (1.0 - smoothstep(0.12, 0.5, abs(along)));
          }
          if (alpha < 0.04) discard;
          vec3 rainBase = vec3(0.68,0.79,0.91);
          vec3 snowBase = vec3(0.94,0.97,1.0);
          vec3 rainColor = mix(rainBase, uRainTint, uRainTintStrength);
          vec3 snowColor = mix(snowBase, uSnowTint, uSnowTintStrength);
          vec3 color = mix(rainColor, snowColor, vSnow);
          gl_FragColor = vec4(color, alpha * uOpacity);
        }`
    });
    this.weatherParticles = new THREE.Points(geometry, this.weatherMaterial);
    this.weatherParticles.name = 'CORE_Weather_Precipitation';
    this.weatherParticles.frustumCulled = false;
    this.weatherParticles.renderOrder = 4;
    this.weatherParticles.visible = false;
    this.scene.add(this.weatherParticles);
    this.weatherPositions = positions;
    this.weatherType = 'clear';
    this.weatherWind = new THREE.Vector2(0, 0);
  }

  updatePrecipitationAppearance() {
    const profile = this.getAtmosphericProfile();
    const composition = profile?.composition || {};
    // Prefer a precipitation-specific chemistry tint when supplied. Older
    // atmosphere records expose visual_tint_rgb, which is the best available
    // composition-derived proxy until aerosol/dissolved-solute fields exist.
    const rawTint = composition.precipitation_tint_rgb || composition.visual_tint_rgb;
    const validTint = Array.isArray(rawTint) && rawTint.length === 3
      && rawTint.every(value => Number.isFinite(Number(value)));
    const tint = validTint
      ? rawTint.map(value => THREE.MathUtils.clamp(Number(value), 0, 1))
      : [1, 1, 1];
    const tintMagnitude = validTint
      ? Math.max(Math.abs(1 - tint[0]), Math.abs(1 - tint[1]), Math.abs(1 - tint[2]))
      : 0;
    const explicitTint = Array.isArray(composition.precipitation_tint_rgb);
    const rainStrength = validTint
      ? THREE.MathUtils.clamp(tintMagnitude * (explicitTint ? 1.8 : 1.35), 0, explicitTint ? 0.72 : 0.42)
      : 0;
    // Snow crystals scatter most visible light, so atmospheric contamination
    // tints snow less strongly than liquid droplets.
    const snowStrength = rainStrength * (explicitTint ? 0.42 : 0.34);
    const uniforms = this.weatherMaterial?.uniforms;
    if (!uniforms) return;
    uniforms.uRainTint.value.setRGB(tint[0], tint[1], tint[2]);
    uniforms.uSnowTint.value.setRGB(tint[0], tint[1], tint[2]);
    uniforms.uRainTintStrength.value = rainStrength;
    uniforms.uSnowTintStrength.value = snowStrength;
    this.precipitationAppearance = {
      tintRgb: tint,
      rainTintStrength: rainStrength,
      snowTintStrength: snowStrength,
      source: validTint ? (explicitTint ? 'precipitation_tint_rgb' : 'visual_tint_rgb') : 'neutral'
    };
  }

  setWeather(type) {
    this.updatePrecipitationAppearance();
    const requested = ['clear', 'rain', 'snow'].includes(type) ? type : 'clear';
    const atmosphere = this.getAtmosphereCode();
    this.weatherType = atmosphere > 0 ? requested : 'clear';
    const active = this.weatherType !== 'clear';
    this.weatherParticles.visible = active && !this.underwater;
    this.weatherMaterial.uniforms.uSnow.value = this.weatherType === 'snow' ? 1 : 0;
    this.weatherMaterial.uniforms.uOpacity.value = this.weatherType === 'snow' ? 0.82 : 0.68;
    const output = this.element('weather-type');
    if (output && output.value !== this.weatherType && atmosphere === 0) {
      output.value = 'clear';
    }
  }

  updateWeather(deltaSeconds) {
    if (!this.weatherParticles || this.weatherType === 'clear' || this.underwater) {
      if (this.weatherParticles) this.weatherParticles.visible = false;
      return;
    }
    this.weatherParticles.visible = true;
    // Precipitation belongs to the cloud deck, not the camera. Keep its
    // emitter centered with the same terrain-following cloud plane.
    const cloudCenterX = Number(this.target?.x ?? this.camera.position.x);
    const cloudCenterZ = Number(this.target?.z ?? this.camera.position.z);
    const centerGround = this.terrain.groundHeightAt(cloudCenterX, cloudCenterZ);
    const cloudAltitude = Math.max(250, Number(this.cloudAltitudeMetres || 2500));
    this.weatherParticles.position.set(cloudCenterX, centerGround + cloudAltitude, cloudCenterZ);
    const speedKmh = Math.max(0, Number(this.currentWindSpeedKmh ?? this.cloudModel?.wind_speed_kmh) || 0);
    const windSpeed = speedKmh / 3.6;
    const direction = THREE.MathUtils.degToRad(Number(this.cloudModel?.wind_direction_degrees) || 0);
    const windX = Math.cos(direction) * windSpeed;
    const windZ = Math.sin(direction) * windSpeed;
    const snow = this.weatherType === 'snow';
    const fallSpeed = snow ? 3.2 : 34;
    const weatherUniforms = this.weatherMaterial.uniforms;
    weatherUniforms.uWindDirection.value.set(Math.cos(direction), Math.sin(direction));
    weatherUniforms.uWindSpeed.value = windSpeed;
    weatherUniforms.uFallSpeed.value = fallSpeed;
    const positions = this.weatherPositions;
    const elapsed = Math.max(0, Math.min(deltaSeconds, 0.05));
    for (let i = 0; i < this.weatherVelocities.length; i++) {
      const j = i * 3;
      positions[j] += windX * elapsed * 0.65;
      positions[j + 2] += windZ * elapsed * 0.65;
      positions[j + 1] -= fallSpeed * this.weatherVelocities[i] * elapsed;
      if (snow) {
        positions[j] += Math.sin(this.weatherPhases[i] + this.orbitalEpochSeconds * 0.8) * elapsed * 1.8;
        positions[j + 2] += Math.cos(this.weatherPhases[i] + this.orbitalEpochSeconds * 0.65) * elapsed * 1.8;
      }
      // Recycle only after the particle has traversed the cloud-to-ground
      // column. It re-enters at cloud base, never beside the camera.
      if (positions[j + 1] < -cloudAltitude + 5) {
        positions[j + 1] = -Math.random() * 35;
        positions[j] = (Math.random() - 0.5) * 420;
        positions[j + 2] = (Math.random() - 0.5) * 420;
      }
      if (positions[j] < -210) positions[j] += 420;
      if (positions[j] > 210) positions[j] -= 420;
      if (positions[j + 2] < -210) positions[j + 2] += 420;
      if (positions[j + 2] > 210) positions[j + 2] -= 420;
    }
    this.weatherParticles.geometry.attributes.position.needsUpdate = true;
  }

  updateCelestialHorizon(mesh) {
    if (!mesh) return;
    // Celestial meshes are rendered in camera-relative sky space, far beyond
    // the terrain depth buffer. Terrain depth testing therefore cannot hide
    // them at the local horizon. Cull only after the entire apparent disc has
    // passed below the horizon; large nearby moons remain visible while any
    // part of their disc is still above it.
    const distance = mesh.position.length();
    const geometryRadius = Number(mesh.geometry?.parameters?.radius || 1);
    const scale = Math.max(mesh.scale?.x || 1, mesh.scale?.y || 1, mesh.scale?.z || 1);
    const angularRadius = Math.atan2(Math.max(0, geometryRadius * scale), Math.max(1, distance));
    const elevation = distance > 0 ? mesh.position.y / distance : -1;
    mesh.visible = elevation + Math.sin(angularRadius) > 0;
    mesh.userData.horizonHiddenAt = mesh.visible ? null : (mesh.userData.horizonHiddenAt ?? this.orbitalEpochSeconds);
  }

  seedPhase(seed) {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
    return ((hash >>> 0) / 4294967296) * Math.PI * 2;
  }

  getStellarColor(record = {}) {
    const spectral = String(record.spectral_class || 'G').trim().charAt(0).toUpperCase();
    const classTemperatures = { O: 35000, B: 20000, A: 8500, F: 6750, G: 5600, K: 4400, M: 3200 };
    const temperature = THREE.MathUtils.clamp(
      Number(record.effective_temperature_k || record.temperature_k || classTemperatures[spectral] || 5600),
      1000, 40000
    );
    // Planck-spectrum blackbody approximation (sRGB), suitable for star-disc
    // tinting and the directional light's chromaticity.
    const t = temperature / 100;
    let r, g, b;
    if (t <= 66) {
      r = 255;
      g = 99.4708025861 * Math.log(t) - 161.1195681661;
      b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    } else {
      r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
      g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
      b = 255;
    }
    return new THREE.Color(
      THREE.MathUtils.clamp(r, 0, 255) / 255,
      THREE.MathUtils.clamp(g, 0, 255) / 255,
      THREE.MathUtils.clamp(b, 0, 255) / 255
    );
  }

  getStellarIrradianceRatio(distanceAu) {
    const luminosity = Math.max(0, Number(this.systemStarRecord?.luminosity_solar ?? 1));
    const distance = Math.max(1e-7, Number(distanceAu) || 1);
    // Relative to Earth's received solar irradiance: luminosity / distance².
    return luminosity / (distance * distance);
  }

  updateAtmosphericSky(sunElevation, irradianceRatio) {
    const uniforms = this.sky?.material?.uniforms;
    if (!uniforms) return;
    const atmosphereCode = this.getAtmosphereCode();
    const atmosphereProfile = this.getAtmosphericProfile();
    const atmosphereDensity = THREE.MathUtils.clamp(Number(atmosphereProfile.scattering_strength) || 0, 0, 1);
    const daylight = THREE.MathUtils.smoothstep(sunElevation, -0.16, 0.22);
    // Atmospheric brightness is tied to incoming stellar energy. The square
    // root keeps the response perceptually useful while still dimming faint
    // stars and distant habitable zones substantially.
    const eclipseTransmission = 1 - THREE.MathUtils.clamp(Number(this.solarEclipseObscuration) || 0, 0, 1);
    const energy = Math.sqrt(Math.max(0, irradianceRatio)) * daylight * eclipseTransmission;
    if (uniforms.uSkyEnergy) uniforms.uSkyEnergy.value = energy;
    if (uniforms.uSunElevation) uniforms.uSunElevation.value = sunElevation;
    if (this.clouds?.material?.uniforms?.uSunElevation) this.clouds.material.uniforms.uSunElevation.value = sunElevation;
    // An airless world cannot have a meteorological cloud deck. Test presets
    // must immediately suppress inherited cloud coverage when UWP changes.
    const cloudCoverage = atmosphereCode === 0
      ? 0
      : THREE.MathUtils.clamp(Number(this.cloudModel?.coverage_fraction) || 0, 0, 0.96);
    if (this.clouds?.material?.uniforms?.uCoverage) this.clouds.material.uniforms.uCoverage.value = cloudCoverage;
    if (this.clouds?.material?.uniforms?.uOpticalDepth) {
      this.clouds.material.uniforms.uOpticalDepth.value = atmosphereCode === 0
        ? 0
        : THREE.MathUtils.clamp(Number(this.cloudModel?.optical_depth) || 0, 0, 1.5);
    }
    if (this.clouds?.material?.uniforms?.uStellarEnergy) this.clouds.material.uniforms.uStellarEnergy.value = Math.sqrt(Math.max(0, irradianceRatio)) * eclipseTransmission;
    if (this.clouds?.material?.uniforms?.uStarColor) this.clouds.material.uniforms.uStarColor.value.copy(this.starColor);
    const shadowUniforms = this.terrain?.terrainMaterial?.userData?.cloudShadowUniforms;
    if (shadowUniforms) {
      const cloudModel = this.cloudModel || {};
      const coverage = atmosphereCode === 0
        ? 0
        : THREE.MathUtils.clamp(Number(cloudModel.coverage_fraction) || 0, 0, 0.96);
      const daylightEnergy = Math.sqrt(Math.max(0, irradianceRatio)) * daylight;
      shadowUniforms.uCloudShadowCoverage.value = coverage;
      // Disable projected cloud shadows until lighting/exposure are independently validated.
      shadowUniforms.uCloudShadowStrength.value = 0;
      shadowUniforms.uCloudShadowTime.value = this.orbitalEpochSeconds || 0;
      shadowUniforms.uCloudShadowDrift.value = Math.max(0, Number(this.currentWindSpeedKmh ?? cloudModel.wind_speed_kmh) || 0) / 3.6;
      shadowUniforms.uCloudShadowWind.value.set(
        Math.cos(THREE.MathUtils.degToRad(Number(cloudModel.wind_direction_degrees) || 0)),
        Math.sin(THREE.MathUtils.degToRad(Number(cloudModel.wind_direction_degrees) || 0))
      );
      const sunDirection = this.sun?.position;
      const sunY = Math.max(0.08, Number(sunDirection?.y || 0.08));
      const altitude = Math.max(250, Number(this.cloudAltitudeMetres || 2500));
      shadowUniforms.uCloudShadowOffset.value.set(
        -Number(sunDirection?.x || 0) / sunY * altitude,
        -Number(sunDirection?.z || 0) / sunY * altitude
      );
    }
    if (uniforms.uStarTint) uniforms.uStarTint.value.copy(this.starColor);
    const compositionTint = atmosphereProfile.composition?.visual_tint_rgb;
    if (uniforms.uCompositionTint && Array.isArray(compositionTint) && compositionTint.length === 3) {
      uniforms.uCompositionTint.value.setRGB(
        THREE.MathUtils.clamp(Number(compositionTint[0]) || 0, 0, 1),
        THREE.MathUtils.clamp(Number(compositionTint[1]) || 0, 0, 1),
        THREE.MathUtils.clamp(Number(compositionTint[2]) || 0, 0, 1)
      );
    }
    if (uniforms.uNight) uniforms.uNight.value = 1 - daylight;
    if (uniforms.uAtmosphere) uniforms.uAtmosphere.value = atmosphereDensity;
    if (uniforms.uDenseAtmosphere) uniforms.uDenseAtmosphere.value =
      ['dense', 'dense_tainted', 'dense_high', 'corrosive', 'insidious'].includes(atmosphereProfile.render_class) ? 1 : 0;
  }

  updateSystemBodyPositions() {
    if (!this.systemBodies) return;
    const skyRadius = 245000;
    const elapsedHours = this.orbitalEpochSeconds / 3600;
    const orbitalPosition = (record, fallbackId) => {
      const periodHours = Math.max(1, Number(record?.orbital_period_days || 365.25) * 24);
      const meanAnomaly = THREE.MathUtils.degToRad(Number(record?.mean_anomaly_deg ?? (this.seedPhase(String(record?.id || fallbackId)) * 180 / Math.PI))) + elapsedHours / periodHours * Math.PI * 2;
      const eccentricity = THREE.MathUtils.clamp(Number(record?.eccentricity || 0), 0, 0.85);
      // Solve Kepler's equation for eccentric anomaly; four Newton steps are
      // sufficient for the low-eccentricity systems currently generated.
      let eccentricAnomaly = meanAnomaly;
      for (let i = 0; i < 5; i++) {
        eccentricAnomaly -= (eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly) - meanAnomaly)
          / (1 - eccentricity * Math.cos(eccentricAnomaly));
      }
      const semiMajorAu = Math.max(0.000001, Number(record?.orbit_au || 1));
      const xOrbit = semiMajorAu * (Math.cos(eccentricAnomaly) - eccentricity);
      const zOrbit = semiMajorAu * Math.sqrt(1 - eccentricity * eccentricity) * Math.sin(eccentricAnomaly);
      const periapsis = THREE.MathUtils.degToRad(Number(record?.argument_periapsis_deg || 0));
      const node = THREE.MathUtils.degToRad(Number(record?.longitude_ascending_node_deg || 0));
      const inclination = THREE.MathUtils.degToRad(Number(record?.inclination_deg || 0));
      const xPeri = xOrbit * Math.cos(periapsis) - zOrbit * Math.sin(periapsis);
      const zPeri = xOrbit * Math.sin(periapsis) + zOrbit * Math.cos(periapsis);
      const xNode = xPeri * Math.cos(node) - zPeri * Math.sin(node);
      const zNode = xPeri * Math.sin(node) + zPeri * Math.cos(node);
      return new THREE.Vector3(xNode, zNode * Math.sin(inclination), zNode * Math.cos(inclination));
    };

    const observerRecord = this.systemBodyRecords.find(record => record.id === this.worldData?.world?.id);
    const observerPosition = orbitalPosition(observerRecord, this.worldData?.world?.id || 'observer');
    // The orbital solution determines season and stellar distance. The local
    // day cycle then moves the star across the observer's sky. The previous
    // quaternion sequence rotated around the wrong axis, leaving many orbital
    // configurations with the star permanently near/below the horizon.
    const orbitalLongitude = Math.atan2(observerPosition.z, observerPosition.x);
    const axialTilt = THREE.MathUtils.degToRad(Number(
      this.worldData?.world?.physical?.axial_tilt_degrees
      ?? this.worldData?.world?.physical?.axial_tilt_deg
      ?? 23.4
    ));
    const declination = Math.asin(THREE.MathUtils.clamp(
      Math.sin(axialTilt) * Math.sin(orbitalLongitude), -1, 1
    ));
    const hourAngle = (this.dayTime / 24) * Math.PI * 2 - Math.PI / 2;
    const starDirection = new THREE.Vector3(
      Math.cos(declination) * Math.cos(hourAngle),
      Math.cos(declination) * Math.sin(hourAngle),
      Math.sin(declination)
    ).normalize();
    // Retain the world-frame transforms used to place companion stars and
    // other system bodies in the camera-relative sky.
    const rotation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1), (this.dayTime / 24) * Math.PI * 2
    );
    const tilt = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0), axialTilt
    );
    const observerOrbitAuForStar = Math.max(1e-7, observerPosition.length());
    this.observerOrbitAu = observerOrbitAuForStar;
    const starRadiusKm = Number(this.systemStarRecord?.radius_solar || 1) * 695700;
    // Keep the visible stellar disc physically plausible and prevent malformed or
    // extremely close orbital records from filling the entire sky.
    const stellarRadiusAu = starRadiusKm / 149597870.7;
    const angularStarRadius = Math.min(0.012, Math.atan2(stellarRadiusAu, observerOrbitAuForStar));
    const apparentStarRadius = skyRadius * Math.tan(angularStarRadius);
    // sunDisc geometry already has an 85-unit base radius; convert the
    // physical apparent radius into a scale factor instead of applying it twice.
    this.sunDisc.scale.setScalar(Math.max(0.01, apparentStarRadius / 85));
    this.solarTelemetry = {
      star: this.systemStarRecord?.stellar_classification || this.systemStarRecord?.spectral_class || 'unknown',
      radiusSolar: Number(this.systemStarRecord?.radius_solar ?? 1),
      luminositySolar: Number(this.systemStarRecord?.luminosity_solar ?? 1),
      observerMatched: Boolean(observerRecord),
      distanceAu: observerOrbitAuForStar,
      angularDiameterDegrees: THREE.MathUtils.radToDeg(2 * Math.atan2(apparentStarRadius, skyRadius)),
      elevationDegrees: THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(starDirection.y, -1, 1)))
    };
    const elevation = starDirection.y;
    const daylight = THREE.MathUtils.smoothstep(elevation, -0.16, 0.22);
    const atmosphereCode = this.getAtmosphereCode();
    const stellarIrradiance = this.getStellarIrradianceRatio(observerOrbitAuForStar);
    this.stellarIrradianceRatio = stellarIrradiance;
    this.sun.color.copy(this.starColor);
    // Keep the renderer's Earth-at-1-AU calibration, but scale direct light
    // and daylight fill by the physical relative stellar flux (L / d²).
    // Bound the real-time preview's lighting range. The physical flux remains
    // available in telemetry, but extreme close-star values must not blow out
    // the entire scene or leave airless terrain unreadably black.
    const previewIrradiance = THREE.MathUtils.clamp(stellarIrradiance, 0.015, 4);
    this.sun.intensity = 2.9 * previewIrradiance * daylight;
    this.hemisphere.intensity = (atmosphereCode === 0 ? 0.22 : 0.08)
      + daylight * 1.35 * Math.sqrt(previewIrradiance);
    this.updateAtmosphericSky(elevation, stellarIrradiance);
    this.sunDisc.visible = !this.underwater && elevation + apparentStarRadius / skyRadius > 0;
    if (this.stars?.material?.uniforms?.uOpacity) {
      const transmission = this.getCelestialAtmosphereTransmission();
      // Stellar visibility follows astronomical twilight, not the broader
      // daylight-lighting curve. Fade in only after the star clears the
      // observer's horizon, reaching full visibility at 18 degrees depression.
      // Star visibility depends on atmospheric scattering, not on whether
      // the system's primary star is technically above the horizon. Thin
      // atmospheres reveal stars well before sunset; vacuum reveals them at
      // full strength at every sun elevation.
      const starFadeStart = THREE.MathUtils.degToRad(30 - Math.min(atmosphereCode, 15) * 2);
      const starFadeEnd = THREE.MathUtils.degToRad(-2 - Math.min(atmosphereCode, 15) * 1.05);
      const twilightVisibility = atmosphereCode === 0
        ? 1
        : 1 - THREE.MathUtils.smoothstep(elevation, starFadeEnd, starFadeStart);
      this.stars.material.uniforms.uOpacity.value =
        twilightVisibility * 0.92 * transmission;
      this.stars.visible = !this.underwater;
    }
    this.sunDisc.position.copy(this.camera.position).addScaledVector(starDirection, skyRadius);
    this.sun.position.copy(this.camera.position).addScaledVector(starDirection, 5000);
    this.sun.target.position.copy(this.camera.position);
    this.sun.target.updateMatrixWorld();
    if (this.terrain?.waterMaterial?.uniforms?.uSunDirection) {
      this.terrain.waterMaterial.uniforms.uSunDirection.value.copy(starDirection);
    }

    this.companionGroup.position.copy(this.camera.position);
    this.companionMeshes.forEach((mesh, index) => {
      const record = mesh.userData.companionRecord || {};
      const periodHours = Math.max(1, Number(record.orbital_period_days || 40) * 24);
      const angle = this.seedPhase(String(record.id || 'companion-' + index)) + elapsedHours / periodHours * Math.PI * 2;
      const direction = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0).applyQuaternion(rotation).normalize();
      mesh.position.copy(direction).multiplyScalar(skyRadius);
      this.updateCelestialHorizon(mesh);
    });

    this.systemBodies.forEach((mesh, index) => {
      const record = mesh.userData.systemBodyRecord || {};
      const relative = orbitalPosition(record, index).sub(observerPosition);
      if (relative.lengthSq() < 1e-8) relative.set(1, 0, 0);
      relative.applyQuaternion(tilt).applyQuaternion(rotation).normalize();
      mesh.position.copy(relative).multiplyScalar(skyRadius);
      // Do not impose a 0.05 AU minimum: nearby moons can be much closer.
      // The floor was shrinking their apparent discs and making them fail
      // the horizon test while a substantial part was still above the horizon.
      const distanceAu = Math.max(1e-7, orbitalPosition(record, index).distanceTo(observerPosition));
      const radiusKm = Math.max(1, Number(record.radius_km || 1000));
      const apparentRadius = skyRadius * radiusKm / (distanceAu * 149597870.7);
      mesh.scale.setScalar(Math.max(1, apparentRadius));
      this.updateCelestialHorizon(mesh);
    });
  }

  /**
   * Fraction of the stellar disc hidden by foreground moons. This is an
   * apparent-disc calculation: it uses the same sky directions and physical
   * angular radii as the rendered bodies, rather than an arbitrary eclipse
   * timer. Multiple overlapping moons are combined conservatively.
   */
  getSolarEclipseObscuration(starDirection) {
    if (!this.moons?.length) return 0;
    const observerOrbitAu = Math.max(1e-7, Number(this.observerOrbitAu || this.worldData?.world?.orbit_au || 1));
    const starRadiusKm = Math.max(1, Number(this.systemStarRecord?.radius_solar || 1) * 695700);
    const starAngularRadius = Math.atan2(starRadiusKm, observerOrbitAu * 149597870.7);
    if (!(starAngularRadius > 0)) return 0;

    let visibleFraction = 1;
    for (const moon of this.moons) {
      const record = moon.userData.moonRecord || {};
      const moonDirection = moon.position.clone().normalize();
      const separation = Math.acos(THREE.MathUtils.clamp(starDirection.dot(moonDirection), -1, 1));
      const moonRadius = Math.max(1, Number(moon.userData.radiusKm || Number(record.diameter_km || 1000) / 2));
      const moonOrbitRadius = Math.max(1, Number(moon.userData.orbitRadiusKm || 1));
      const moonAngularRadius = Math.atan2(moonRadius, moonOrbitRadius);
      if (separation >= starAngularRadius + moonAngularRadius) continue;

      const r = starAngularRadius;
      const R = moonAngularRadius;
      let overlapArea = 0;
      if (separation <= Math.abs(R - r)) {
        overlapArea = Math.PI * Math.min(R, r) ** 2;
      } else if (separation < R + r) {
        const d = separation;
        const a = Math.acos(THREE.MathUtils.clamp((d * d + r * r - R * R) / (2 * d * r), -1, 1));
        const b = Math.acos(THREE.MathUtils.clamp((d * d + R * R - r * r) / (2 * d * R), -1, 1));
        const triangle = 0.5 * Math.sqrt(Math.max(0,
          (-d + r + R) * (d + r - R) * (d - r + R) * (d + r + R)
        ));
        overlapArea = r * r * a + R * R * b - triangle;
      }
      const covered = THREE.MathUtils.clamp(overlapArea / (Math.PI * r * r), 0, 1);
      visibleFraction *= 1 - covered;
      if (visibleFraction < 0.0001) return 1;
    }
    return THREE.MathUtils.clamp(1 - visibleFraction, 0, 1);
  }

  updateMoonPositions() {
    if (!this.moons?.length) return;
    const skyRadius = 245000;
    this.moons.forEach(moon => {
      const record = moon.userData.moonRecord || {};
      const period = Math.max(1, Number(record.orbital_period_hours || 48));
      const phase = THREE.MathUtils.degToRad(Number(record.phase_degrees || 0));
      const inclination = THREE.MathUtils.degToRad(Number(record.inclination_degrees || 0));
      const angle = phase + (this.orbitalEpochSeconds / 3600 / period) * Math.PI * 2;
      const horizontal = Math.cos(inclination);
      const direction = new THREE.Vector3(
        Math.cos(angle) * horizontal,
        Math.sin(angle) * horizontal,
        Math.sin(inclination) * Math.sin(angle)
      ).normalize();
      const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (this.dayTime / 24) * Math.PI * 2);
      const axialTilt = THREE.MathUtils.degToRad(Number(this.worldData?.world?.physical?.axial_tilt_deg || 23.4));
      const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), axialTilt);
      direction.applyQuaternion(tilt).applyQuaternion(rotation).normalize();
      moon.position.copy(direction).multiplyScalar(skyRadius);
      this.updateCelestialHorizon(moon);
    });
  }

  /**
   * Reflected lunar flux estimate shared by terrain, clouds, and night sky.
   * Uses a Lambert-sphere phase function and inverse-square geometry. The
   * renderer gain only converts the tiny physical ratio into scene-light units.
   */
  updateMoonlight() {
    const sunDirection = this.sun.position.clone().sub(this.camera.position).normalize();
    const weightedDirection = new THREE.Vector3();
    let reflectedFluxRatio = 0;

    (this.moons || []).forEach(moon => {
      const record = moon.userData.moonRecord || {};
      const moonDirection = moon.position.clone().normalize();
      const radiusKm = Math.max(1, Number(moon.userData.radiusKm || Number(record.diameter_km || 1000) / 2));
      const orbitDistanceKm = Math.max(1, Number(
        moon.userData.orbitRadiusKm
        || Number(record.orbital_radius_planet_radii || 12) * Number(this.worldData?.world?.physical?.radius_km || 800)
      ));
      const albedo = THREE.MathUtils.clamp(Number(record.bond_albedo ?? record.albedo ?? 0.12), 0.02, 0.9);
      // Full phase occurs when the moon lies opposite the host star in the sky.
      const phaseCosine = THREE.MathUtils.clamp(sunDirection.dot(moonDirection.clone().negate()), -1, 1);
      const phaseAngle = Math.acos(phaseCosine);
      const lambertPhase = (Math.sin(phaseAngle) + (Math.PI - phaseAngle) * Math.cos(phaseAngle)) / Math.PI;
      const aboveHorizon = THREE.MathUtils.smoothstep(moonDirection.y, -0.04, 0.12);
      const moonFlux = Math.max(0, this.stellarIrradianceRatio || 0)
        * albedo * (radiusKm / orbitDistanceKm) ** 2
        * (2 / 3) * Math.max(0, lambertPhase) * aboveHorizon;
      if (moonFlux > 0) {
        reflectedFluxRatio += moonFlux;
        weightedDirection.addScaledVector(moonDirection, moonFlux);
      }
    });

    if (weightedDirection.lengthSq() > 1e-20) {
      weightedDirection.normalize();
      this.moonlight.position.copy(this.camera.position).addScaledVector(weightedDirection, 5000);
      this.moonlight.target.position.copy(this.camera.position);
      this.moonlight.target.updateMatrixWorld();
    }
    // Earth/full-Moon geometry yields a reflected flux ratio on the order of
    // 10^-6. This gain is renderer calibration, not a physical multiplier.
    const sceneIntensity = Math.min(0.22, reflectedFluxRatio * 2.9 * 6000);
    this.moonlight.intensity = sceneIntensity;
    this.moonlight.visible = sceneIntensity > 0.00001;
    this.moonlight.color.copy(this.starColor).lerp(new THREE.Color(0xb9c9e4), 0.28);

    const shaderEnergy = Math.min(0.2, sceneIntensity / 2.9 * 8);
    const skyUniforms = this.sky?.material?.uniforms;
    if (skyUniforms?.uMoonlight) skyUniforms.uMoonlight.value = shaderEnergy;
    const cloudUniforms = this.clouds?.material?.uniforms;
    if (cloudUniforms?.uMoonlight) cloudUniforms.uMoonlight.value = shaderEnergy;

    const daylight = THREE.MathUtils.smoothstep(sunDirection.y, -0.16, 0.22);
    this.hemisphere.intensity = 0.006
      + daylight * 1.65 * Math.sqrt(Math.max(0, this.stellarIrradianceRatio || 0))
      + sceneIntensity * 0.55;
    this.hemisphere.color.copy(this.starColor).lerp(this.moonlight.color, daylight < 0.05 ? 0.72 : 0.05);
    this.hemisphere.groundColor.set(0x252b35);
    this.moonlight.userData.reflectedFluxRatio = reflectedFluxRatio;
  }

  updateSolarLighting() {
    // There must be one source of truth for the primary star's direction.
    // updateSystemBodyPositions() derives it from the canonical orbital record
    // and updates the disc, directional light, sky, and stellar irradiance.
    this.updateSystemBodyPositions();
    const starDirection = this.sun.position.clone().sub(this.camera.position).normalize();
    this.solarEclipseObscuration = this.getSolarEclipseObscuration(starDirection);
    this.solarVisibilityFactor = 1 - this.solarEclipseObscuration;
    this.sun.intensity *= this.solarVisibilityFactor;
    this.hemisphere.intensity *= 1 - this.solarEclipseObscuration * 0.82;
    this.updateAtmosphericSky(starDirection.y, this.stellarIrradianceRatio || 1);
    this.updateMoonPositions();
    this.updateMoonlight();
  }

  setTimeOfDay(hour) {
    this.dayTime = THREE.MathUtils.clamp(hour, 0, 24);
    this.updateSolarLighting();
    const output = this.element('time-value');
    if (output) output.textContent = String(Math.floor(this.dayTime)).padStart(2, '0')
      + ':' + String(Math.round((this.dayTime % 1) * 60)).padStart(2, '0');
    this.applyFog();
  }

  setTimePlayback(playing) {
    this.timePlaying = Boolean(playing);
    const button = this.element('time-play-toggle');
    if (button) {
      button.textContent = this.timePlaying ? 'Pause cycle' : 'Play cycle';
      button.setAttribute('aria-pressed', String(!this.timePlaying));
    }
  }

  element(id) { return document.getElementById(id); }
  value(id) { return this.element(id)?.value; }

  setChunkCacheEnabled(enabled) { this.terrain.chunkCache?.setEnabled(enabled); }

  async clearCurrentPlanetCache() {
    if (!this.terrain.cachePlanetId || !this.terrain.chunkCache) return 0;
    return this.terrain.chunkCache.deletePlanet(this.terrain.cachePlanetId);
  }

  generate() {
    const data = this.worldData;
    if (!data?.world || !data?.geography || !data?.terrain) {
      throw new Error('CORE did not provide the required world, geography, and terrain records.');
    }
    const metrics = this.terrain.generate({
      worldData: data,
      detail: Number(this.value('detail') || 5),
      wireframe: Boolean(this.element('wireframe-enabled')?.checked),
      waterConfig: this.waterConfig
    });
    this.applyAtmosphere();
    this.updatePrecipitationAppearance();
    if (this.grounded) this.spawnGroundActor();
    const world = data.world;
    this.element('world-status').textContent = 'STAGE 1 · ENVIRONMENT RENDERED';
    this.element('world-source-readout').textContent =
      'WORLD DATA: ' + (data.universe?.seed ?? 'CORE') + ' · ' + (data.system?.name ?? 'SYSTEM') + ' · ' + world.name;
    this.element('terrain-readout').textContent =
      'STREAMED TERRAIN · ' + metrics.loadedWidthMetres + ' m × ' + metrics.loadedWidthMetres +
      ' m · ' + metrics.loadedChunks + ' CHUNKS · ' + metrics.triangles.toLocaleString() + ' triangles';
    this.element('scale-readout').textContent =
      'LOCAL SCALE · 1 UNIT = 1 METRE · BEACON ' + metrics.referenceMarkerHeight.toFixed(1) + ' m';
    this.element('world-stats').textContent =
      'World ' + world.id + ' · Planet radius ' + metrics.planetRadiusKm.toLocaleString() +
      ' km · Moons ' + (Array.isArray(world.moons) ? world.moons.length : 0) +
      ' · Seed ' + metrics.seed.slice(0, 16) + '…';
    this.element('uwp-summary').textContent =
      'UWP ' + (world.uwp ?? '—') + ' · ' + String(world.type ?? 'world').replaceAll('_', ' ');
    return metrics;
  }

  bindControls() {
    const bind = (id, event, callback) => this.element(id)?.addEventListener(event, callback);
    bind('generate-world', 'click', () => window.CORE_ENVIRONMENT?.resolveWorld?.());
    bind('perf-copy', 'click', () => this.copyPerformanceReport());
    bind('detail', 'input', event => {
      this.element('detail-value').textContent = event.target.value + ' / 8';
    });
    bind('detail', 'change', () => {
      this.generate();
      this.focusBeacon();
    });
    bind('wireframe-enabled', 'change', event => this.terrain.setWireframe(event.target.checked));
    const waterToggle = this.element('water-enabled');
    if (waterToggle) {
      const applyWaterToggle = event => this.terrain.setWaterVisible(event.currentTarget.checked);
      waterToggle.addEventListener('input', applyWaterToggle);
      waterToggle.addEventListener('change', applyWaterToggle);
      // Keep the control's initial state authoritative for the scene.
      this.terrain.setWaterVisible(waterToggle.checked);
    }
    bind('reset-view', 'click', () => this.focusBeacon());
    bind('zoom-distance', 'input', event => this.setZoom(Number(event.target.value)));
    bind('zoom-in', 'click', () => this.setZoom(this.distance * .82));
    bind('zoom-out', 'click', () => this.setZoom(this.distance * 1.22));
    bind('fog-enabled', 'change', () => this.applyFog());
    bind('fog-distance', 'input', () => this.applyFog());
    bind('time-of-day', 'input', event => this.setTimeOfDay(Number(event.target.value)));
    bind('time-play-toggle', 'click', () => this.setTimePlayback(!this.timePlaying));
    bind('time-play-speed', 'change', event => {
      this.timeSpeed = THREE.MathUtils.clamp(Number(event.target.value) || 1, 0.25, 60);
    });
    this.setTimePlayback(this.timePlaying);
    this.timeSpeed = Number(this.value('time-play-speed') || 1);
    const applyWindStrength = value => {
      // This is an absolute atmospheric wind speed, not a multiplier.
      // The 1,800 km/h ceiling reaches powerful gas-giant jet-stream speeds.
      this.currentWindSpeedKmh = THREE.MathUtils.clamp(Number(value) || 0, 0, 1800);
      this.windStrengthMultiplier = this.currentWindSpeedKmh /
        Math.max(1, Number(this.cloudModel?.wind_speed_kmh) || 1);
      const out = this.element('wind-value');
      if (out) out.textContent = Math.round(this.currentWindSpeedKmh).toLocaleString() + ' km/h';
      if (this.clouds?.material?.uniforms?.uWindSpeed) {
        this.clouds.material.uniforms.uWindSpeed.value = this.currentWindSpeedKmh / 3.6;
      }
    };
    bind('wind-strength', 'input', event => applyWindStrength(event.target.value));
    const windControl = this.element('wind-strength');
    const initialWindSpeed = THREE.MathUtils.clamp(
      Number(this.cloudModel?.wind_speed_kmh) || 50, 0, 1800
    );
    if (windControl) windControl.value = String(initialWindSpeed);
    applyWindStrength(initialWindSpeed);
    bind('weather-type', 'change', event => this.setWeather(event.target.value));
    this.setWeather(this.value('weather-type') || 'clear');
    this.setTimeOfDay(Number(this.value('time-of-day') || 14));

    // Keyboard flight must keep working after clicking Resolve World or any
    // other control. Use physical key codes (layout-independent) and capture
    // phase so focused buttons cannot intercept movement input.
    const isEditable = target => target instanceof HTMLElement && (
      target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
    );
    const keyForEvent = event => {
      const codeMap = {
        KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyQ: 'q', KeyE: 'e',
        ShiftLeft: 'shift', ShiftRight: 'shift',
        ArrowUp: 'arrowup', ArrowLeft: 'arrowleft',
        ArrowDown: 'arrowdown', ArrowRight: 'arrowright'
      };
      return codeMap[event.code] || event.key.toLowerCase();
    };
    const movementKeys = new Set([
      'w', 'a', 's', 'd', 'q', 'e', 'shift',
      'arrowup', 'arrowleft', 'arrowdown', 'arrowright'
    ]);
    this.handleMovementKeyDown = event => {
      if (isEditable(event.target)) return;
      const key = keyForEvent(event);
      if (!movementKeys.has(key)) return;
      event.preventDefault();
      this.keys.add(key);
    };
    this.handleMovementKeyUp = event => {
      this.keys.delete(keyForEvent(event));
    };
    this.handleMovementBlur = () => this.keys.clear();
    window.addEventListener('keydown', this.handleMovementKeyDown, true);
    window.addEventListener('keyup', this.handleMovementKeyUp, true);
    window.addEventListener('blur', this.handleMovementBlur);
    document.addEventListener('visibilitychange', this.handleMovementBlur);

    const canvas = this.renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '3D world view. Use W A S D to move, Q and E for vertical movement, and Shift to move faster.');
    // Keep browser gestures and text/image dragging from stealing camera input.
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('dragstart', event => event.preventDefault());

    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 && event.button !== 2) return;
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      this.drag = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        button: event.button
      };
      canvas.style.cursor = 'grabbing';
      try { canvas.setPointerCapture(event.pointerId); } catch (_) {}
    });

    // Listen on window as a fallback if pointer capture is interrupted.
    window.addEventListener('pointermove', event => {
      if (!this.drag || event.pointerId !== this.drag.pointerId) return;
      event.preventDefault();
      const dx = event.clientX - this.drag.x;
      const dy = event.clientY - this.drag.y;
      if (this.drag.button === 2) {
        const forward = new THREE.Vector3();
        this.camera.getWorldDirection(forward);
        const right = new THREE.Vector3().crossVectors(forward, this.camera.up).normalize();
        const up = new THREE.Vector3(0, 1, 0);
        const panScale = this.distance * .0018;
        this.target.addScaledVector(right, -dx * panScale);
        this.target.addScaledVector(up, dy * panScale);
      } else {
        this.yaw -= dx * .008;
        // Pitch is the camera's orbit elevation around its target:
        // positive looks down from above, negative looks up from below.
        // Allow both hemispheres so the user can inspect the zenith and the
        // celestial star rather than being stopped at the horizon.
        this.pitch = THREE.MathUtils.clamp(
          this.pitch + dy * .006,
          -Math.PI / 2 + 0.015,
          Math.PI / 2 - 0.015
        );
      }
      this.drag.x = event.clientX;
      this.drag.y = event.clientY;
    }, { passive: false });

    const endDrag = event => {
      if (!this.drag || (event.pointerId !== undefined && event.pointerId !== this.drag.pointerId)) return;
      this.drag = null;
      canvas.style.cursor = 'grab';
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('lostpointercapture', endDrag);

    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      this.setZoom(this.distance * Math.exp(event.deltaY * .001));
    }, { passive: false });
  }

  focusBeacon() {
    const beacon = this.terrain.referenceGroup;
    if (!beacon) return;
    this.distance = 230;
    // The workbench should open looking toward the actual primary star, not
    // down at the terrain marker. Calculate the current canonical star vector
    // first, then place the orbit target along that vector so the camera stays
    // at the beacon while its view points into the sky.
    this.updateSolarLighting();
    const starDirection = this.sunDisc.position.clone().sub(this.camera.position).normalize();
    const cameraOffset = starDirection.clone().negate();
    this.yaw = Math.atan2(cameraOffset.x, cameraOffset.z);
    this.pitch = Math.asin(THREE.MathUtils.clamp(cameraOffset.y, -1, 1));
    this.target.copy(beacon.position).addScaledVector(starDirection, this.distance);
    this.setZoom(this.distance);
    this.updateCamera();
  }

  setZoom(value) {
    this.distance = THREE.MathUtils.clamp(Number(value) || 230, 25, 900);
    const slider = this.element('zoom-distance');
    if (slider) {
      slider.min = '25';
      slider.max = '900';
      slider.value = String(Math.round(this.distance));
    }
    const output = this.element('zoom-value');
    if (output) output.textContent = Math.round(this.distance) + ' m';
    this.updateCamera();
  }

  updateCamera() {
    const horizontal = Math.cos(this.pitch) * this.distance;
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * horizontal,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(this.yaw) * horizontal
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.target);
  }

  getAtmosphereCode() {
    // The selected UWP is the source of truth for atmosphere presets.
    // Generator parameters may contain defaults from the base planet and
    // must not override a test preset such as A5603100 (airless).
    const uwp = String(this.worldData?.world?.uwp ?? '').toUpperCase();
    const uwpCode = Number.parseInt(uwp[2], 16);
    if (Number.isFinite(uwpCode)) return uwpCode;
    const generatorCode = Number(this.worldData?.terrain?.generator?.parameters?.atmosphere_code);
    return Number.isFinite(generatorCode) ? generatorCode : 5;
  }

  getAtmosphericProfile() {
    const supplied = this.worldData?.environment?.atmosphere_model
      || this.worldData?.climate?.parameters?.atmosphere_model;
    if (supplied && Number.isFinite(Number(supplied.scattering_strength))) return supplied;
    const code = THREE.MathUtils.clamp(this.getAtmosphereCode(), 0, 15);
    // Compatibility fallback for older environment payloads.
    return {
      code,
      scattering_strength: code === 0 ? 0 : THREE.MathUtils.clamp(code / 6, 0.08, 1),
      render_class: code >= 13 ? 'dense_high' : (code >= 10 ? 'exotic' : 'standard')
    };
  }

  getCelestialAtmosphereTransmission() {
    const atmosphereCode = THREE.MathUtils.clamp(this.getAtmosphereCode(), 0, 15);
    // Dense atmospheres attenuate distant starlight; they do not make the
    // entire celestial sky disappear. Keep a small residual transmission
    // for high-atmosphere worlds and let the sky shader provide the haze.
    return atmosphereCode <= 8
      ? 1
      : THREE.MathUtils.lerp(0.28, 0.08, (atmosphereCode - 9) / 6);
  }

  applyAtmosphere() {
    const atmosphereCode = THREE.MathUtils.clamp(this.getAtmosphereCode(), 0, 15);
    const atmosphereProfile = this.getAtmosphericProfile();
    const density = THREE.MathUtils.clamp(Number(atmosphereProfile.scattering_strength) || 0, 0, 1);
    const dense = ['dense', 'dense_tainted', 'dense_high', 'corrosive', 'insidious'].includes(atmosphereProfile.render_class) ? 1 : 0;
    const uniforms = this.sky?.material?.uniforms;
    if (uniforms?.uAtmosphere) uniforms.uAtmosphere.value = density;
    if (uniforms?.uDenseAtmosphere) uniforms.uDenseAtmosphere.value = dense;
    const compositionTint = atmosphereProfile.composition?.visual_tint_rgb;
    if (uniforms?.uCompositionTint && Array.isArray(compositionTint) && compositionTint.length === 3) {
      uniforms.uCompositionTint.value.setRGB(
        THREE.MathUtils.clamp(Number(compositionTint[0]) || 0, 0, 1),
        THREE.MathUtils.clamp(Number(compositionTint[1]) || 0, 0, 1),
        THREE.MathUtils.clamp(Number(compositionTint[2]) || 0, 0, 1)
      );
    }
    // An airless world has no atmospheric sky dome at all: show a black
    // vacuum backdrop while leaving celestial objects visible.
    if (this.sky) this.sky.visible = atmosphereCode > 0 && !this.underwater;
    if (this.clouds) this.clouds.visible = atmosphereCode > 0 && !this.underwater && Number(this.cloudModel?.coverage_fraction || 0) > 0.015;
    this.scene.background = this.underwater
      ? new THREE.Color(0x0b3549)
      : (atmosphereCode === 0 ? new THREE.Color(0x000000) : null);
    if (this.hemisphere) this.hemisphere.intensity = atmosphereCode === 0 ? 0.035 : THREE.MathUtils.lerp(0.45, 1.35, density);
    if (this.sun) this.sun.intensity = atmosphereCode === 0 ? 3.4 : THREE.MathUtils.lerp(3.4, 1.5, density);
    if (this.stars) this.stars.visible = !this.underwater;
    if (this.moonGroup) this.moonGroup.visible = !this.underwater;
    if (this.weatherParticles) this.weatherParticles.visible =
      this.weatherType !== 'clear' && atmosphereCode > 0 && !this.underwater;
  }

  applyFog() {
    if (this.underwater) {
      this.scene.fog = new THREE.Fog(0x0b3549, 4, 180);
      return;
    }
    if (!this.element('fog-enabled')?.checked) {
      this.scene.fog = null;
      return;
    }

    const atmosphereCode = THREE.MathUtils.clamp(this.getAtmosphereCode(), 0, 15);
    const profile = this.getAtmosphericProfile();
    const scattering = THREE.MathUtils.clamp(Number(profile.scattering_strength) || 0, 0, 1);
    if (atmosphereCode === 0 || scattering <= 0) {
      this.scene.fog = null;
      return;
    }

    // Fog range follows the estimated atmospheric column rather than treating
    // every non-vacuum UWP as the same generic atmosphere. Keep the workbench
    // distance control as a user-adjustable baseline.
    const pressure = Math.max(0, Number(profile.pressure_atm_estimate) || 0);
    const pressureFactor = THREE.MathUtils.clamp(Math.sqrt(Math.max(0.025, pressure)), 0.18, 2.4);
    const opticalDepth = THREE.MathUtils.clamp(scattering * pressureFactor, 0.025, 1.8);
    const baseline = Math.max(300, Number(this.value('fog-distance') || 220) * 8);
    const near = Math.max(80, baseline / (0.55 + opticalDepth * 1.8));
    const far = near + Math.max(650, 5200 / (0.35 + opticalDepth * 1.65));

    // Gas-mixture tint and the current stellar illumination determine fog
    // color. At night the same atmosphere remains present but contributes
    // much less visible scattered light.
    const tint = profile.composition?.visual_tint_rgb;
    const fogColor = new THREE.Color(0.58, 0.64, 0.72);
    if (Array.isArray(tint) && tint.length === 3) {
      fogColor.setRGB(
        THREE.MathUtils.clamp(Number(tint[0]) || 0, 0, 1),
        THREE.MathUtils.clamp(Number(tint[1]) || 0, 0, 1),
        THREE.MathUtils.clamp(Number(tint[2]) || 0, 0, 1)
      );
    }
    fogColor.multiply(this.starColor || new THREE.Color(1, 1, 1));
    const stellarLight = Math.sqrt(Math.max(0, Number(this.sun?.intensity) || 0) / 2.9);
    const fogBrightness = THREE.MathUtils.clamp(0.025 + stellarLight * 0.72, 0.025, 0.9);
    fogColor.multiplyScalar(fogBrightness);
    this.scene.fog = new THREE.Fog(fogColor, near, far);
  }

  keepCameraAboveGround() {
    // In walk mode the camera orbits the actor. Clamping the camera against
    // terrain at the camera's offset position moves the orbit target vertically,
    // which can lift the actor and make shorelines behave like invisible ramps.
    // Grounded actor height is handled directly by updateMovement instead.
    if (this.grounded) return;
    if (!this.terrain?.groundHeightAt) return;
    const groundY = this.terrain.groundHeightAt(this.camera.position.x, this.camera.position.z);
    const minimumY = groundY + 2.0;
    if (this.camera.position.y < minimumY) {
      const correction = minimumY - this.camera.position.y;
      this.target.y += correction;
      this.updateCamera();
    }
  }

  updateUnderwater() {
    // The generated ocean surface sits just above the zero-height sea level.
    // Account for the planet's local curvature so submersion is consistent
    // while travelling away from the origin.
    const radius = this.terrain.planetRadiusMetres || 4000000;
    const curvature = (this.camera.position.x ** 2 + this.camera.position.z ** 2) / (2 * radius);
    const waterline = -curvature + 0.12;
    const submerged = this.camera.position.y < waterline - 0.08;
    if (submerged === this.underwater) return;
    this.underwater = submerged;
    if (this.terrain.waterMaterial?.uniforms?.uUnderwater) {
      this.terrain.waterMaterial.uniforms.uUnderwater.value = submerged ? 1 : 0;
    }
    const atmosphereCode = this.getAtmosphereCode();
    this.sky.visible = !submerged && atmosphereCode > 0;
    if (this.clouds) this.clouds.visible = !submerged && atmosphereCode > 0 && Number(this.cloudModel?.coverage_fraction || 0) > 0.015;
    this.sunDisc.visible = !submerged && this.sunDisc.visible;
    this.stars.visible = !submerged;
    if (this.moonGroup) this.moonGroup.visible = !submerged;
    this.scene.background = submerged
      ? new THREE.Color(0x0b3549)
      : (atmosphereCode === 0 ? new THREE.Color(0x000000) : null);
    this.applyFog();
  }

  resize() {
    if (this.disposed) return;
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  setGrounded(enabled) {
    this.grounded = enabled;
    this.swimming = false;
    this.keys.clear();
    if (enabled) {
      if (!this.actor) this.createGroundActor();
      this.spawnGroundActor();
      this.setZoom(25);
    } else {
      this.setZoom(230);
    }
    if (this.actor) this.actor.visible = enabled;
  }

  createGroundActor() {
    const actor = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.1, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0xe8b85d }));
    body.position.y = 0.87;
    actor.add(body);
    // Diagnostic soles: their bottom is exactly at the actor's local Y=0.
    for (const x of [-0.16, 0.16]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.42),
        new THREE.MeshStandardMaterial({ color: 0x263c52 }));
      foot.position.set(x, 0.06, -0.07);
      actor.add(foot);
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.35, 8),
      new THREE.MeshStandardMaterial({ color: 0x293c51 }));
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 1.15, -0.36);
    actor.add(nose);
    actor.visible = false;
    this.scene.add(actor);
    this.actor = actor;
  }

  spawnGroundActor() {
    if (!this.actor) return;
    // Prefer nearby dry terrain; the orbit target may be over water.
    const originX = this.target.x, originZ = this.target.z;
    let x = originX, z = originZ;
    let dry = this.terrain.sampleHeight(x, z) > 0.1;
    for (let radius = 100; !dry && radius <= 3000; radius += 100) {
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6;
        const px = originX + Math.cos(angle) * radius;
        const pz = originZ + Math.sin(angle) * radius;
        if (this.terrain.sampleHeight(px, pz) > 0.1) {
          x = px; z = pz; dry = true; break;
        }
      }
    }
    const floor = this.terrain.groundHeightAt(x, z);
    const water = this.swimWaterline(x, z);
    this.swimming = floor < water - 1.5;
    const y = this.swimming ? water - 1.5 : floor;
    this.actor.position.set(x, y, z);
    this.target.set(x, y + 1.5, z);
  }

  swimWaterline(x, z) {
    const radius = this.terrain.planetRadiusMetres || 4000000;
    return -(x * x + z * z) / (2 * radius) + 0.12;
  }

  updateMovement(deltaSeconds) {
    if (!this.keys.size || deltaSeconds <= 0) return;
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) forward.set(0, 0, -1);
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const direction = new THREE.Vector3();
    if (this.keys.has('w') || this.keys.has('arrowup')) direction.add(forward);
    if (this.keys.has('s') || this.keys.has('arrowdown')) direction.sub(forward);
    if (this.keys.has('d') || this.keys.has('arrowright')) direction.add(right);
    if (this.keys.has('a') || this.keys.has('arrowleft')) direction.sub(right);
    if (direction.lengthSq() > 0) {
      direction.normalize();
      const speed = (this.grounded ? 4 : 45) * (this.keys.has('shift') ? (this.grounded ? 10 : 30) : 1) * deltaSeconds;
      if (this.grounded && this.actor) {
        const next = this.actor.position.clone().addScaledVector(direction, speed);
        const floor = this.terrain.groundHeightAt(next.x, next.z);
        const water = this.swimWaterline(next.x, next.z);
        // Feet follow the seabed until there is enough water to float.
        const swimDepth = 1.5;
        const swimming = water - floor >= swimDepth;
        if (swimming) {
          const previousWater = this.swimWaterline(this.actor.position.x, this.actor.position.z);
          const depth = this.swimming ? Math.max(0, previousWater - swimDepth - this.actor.position.y) : 0;
          next.y = Math.max(floor, water - swimDepth - depth);
        } else next.y = floor;
        this.swimming = swimming;
        const offset = next.clone().sub(this.actor.position);
        this.actor.position.copy(next);
        this.actor.rotation.y = Math.atan2(-direction.x, -direction.z);
        this.target.add(offset);
      } else this.target.addScaledVector(direction, speed);
    }
    if (this.grounded) {
      if (this.actor && this.swimming) {
        const pos = this.actor.position;
        const floor = this.terrain.groundHeightAt(pos.x, pos.z);
        const surface = this.swimWaterline(pos.x, pos.z) - 1.5;
        const vertical = (this.keys.has('e') ? 1 : 0) - (this.keys.has('q') ? 1 : 0);
        const speed = (this.keys.has('shift') ? 20 : 4) * deltaSeconds;
        const y = Math.max(floor, Math.min(surface, pos.y + vertical * speed));
        this.target.y += y - pos.y;
        pos.y = y;
      }
      return;
    }
    // Vertical flight uses the same base speed and sprint multiplier as horizontal flight.
    const vertical = (this.keys.has('shift') ? 30 : 1) * 45 * deltaSeconds;
    if (this.keys.has('e')) this.target.y += vertical;
    if (this.keys.has('q')) this.target.y -= vertical;
  }

  updateWaterReflection(deltaSeconds) {
    const material = this.terrain?.waterMaterial;
    if (!material?.uniforms?.uSkyReflection) return;
    this.reflectionElapsed += deltaSeconds;
    // A 512px cube map updated at 4 Hz captures the live sky, stars, sun and moons
    // without paying the six-face render cost on every animation frame.
    if (this.reflectionElapsed < 0.25 && material.uniforms.uReflectionReady.value > 0) return;
    this.reflectionElapsed = 0;
    const environment = this.terrain.environmentGroup;
    const wasVisible = environment?.visible ?? false;
    if (environment) environment.visible = false;
    const previousBackground = this.scene.background;
    this.scene.background = null;
    this.reflectionCamera.position.copy(this.camera.position);
    this.reflectionCamera.update(this.renderer, this.scene);
    if (environment) environment.visible = wasVisible;
    this.scene.background = previousBackground;
    material.uniforms.uSkyReflection.value = this.reflectionTarget.texture;
    material.uniforms.uReflectionReady.value = 1;
  }

  animate() {
    if (this.disposed) return;
    requestAnimationFrame(() => this.animate());
    const now = performance.now();
    const frameElapsedMs = Math.max(0, now - this.lastFrameTime);
    const deltaSeconds = Math.min(frameElapsedMs / 1000, 0.05);
    this.lastFrameTime = now;
    this.timer.update();
    if (this.timePlaying) {
      this.dayTime = (this.dayTime + deltaSeconds * 24 / 1200 * this.timeSpeed) % 24;
      this.orbitalEpochSeconds += deltaSeconds * 72 * this.timeSpeed;
    }
    // Keep the star, sky, and solar-driven effects synchronized with the
    // advancing simulation clock, not only with manual slider changes.
    this.updateSolarLighting();
    this.fogRefreshElapsed = (this.fogRefreshElapsed || 0) + deltaSeconds;
    if (this.fogRefreshElapsed >= 1) {
      this.fogRefreshElapsed = 0;
      this.applyFog();
    }
    this.updateMovement(deltaSeconds);
    this.updateWeather(deltaSeconds);
    this.terrain.update(this.timer.getElapsed());
    const terrainShifted = this.terrain.updateStreaming(this.target.x, this.target.z);
    const addonWaterTime = this.terrain.nearWaterSurface?.material?.uniforms?.time;
    if (addonWaterTime) addonWaterTime.value += deltaSeconds * 0.5;
    if (terrainShifted && this.terrain.metrics) {
      const metrics = this.terrain.metrics;
      this.element('terrain-readout').textContent =
        'STREAMED TERRAIN · ' + metrics.loadedWidthMetres + ' m × ' + metrics.loadedWidthMetres +
        ' m · ' + metrics.loadedChunks + ' CHUNKS · ' + metrics.triangles.toLocaleString() + ' triangles';
    }
    this.updateCamera();
    this.keepCameraAboveGround();
    this.updateUnderwater();
    this.sky.position.copy(this.camera.position);
    if (this.clouds) {
      const cloudCenterX = Number(this.target?.x ?? this.camera.position.x);
      const cloudCenterZ = Number(this.target?.z ?? this.camera.position.z);
      const ground = this.terrain.groundHeightAt(cloudCenterX, cloudCenterZ);
      this.clouds.position.set(cloudCenterX, ground + this.cloudAltitudeMetres, cloudCenterZ);
      this.clouds.material.uniforms.uTime.value += deltaSeconds;
      const shadowUniforms = this.terrain?.terrainMaterial?.userData?.cloudShadowUniforms;
      if (shadowUniforms) shadowUniforms.uCloudShadowTime.value += deltaSeconds;
    }
    this.stars.position.copy(this.camera.position);
    this.moonGroup.position.copy(this.camera.position);
    this.systemBodyGroup.position.copy(this.camera.position);
    this.updateMoonPositions();
    this.updateSystemBodyPositions();
    this.updateMoonlight();
    this.updateWaterReflection(deltaSeconds);
    this.renderer.render(this.scene, this.camera);
    this.recordPerformance(now, frameElapsedMs);
    const position = this.camera.position;
    const readout = this.element('camera-readout');
    if (readout) readout.textContent =
      'CAMERA · X ' + position.x.toFixed(0) + ' m · Y ' + position.y.toFixed(0) +
      ' m · Z ' + position.z.toFixed(0) + ' m · DRAW ' + this.renderer.info.render.calls;
  }

  measureCloudField() {
    const source = this.clouds?.material;
    if (!source?.fragmentShader || !source.uniforms?.uCoverage) return null;
    const main = source.fragmentShader.indexOf('void main()');
    if (main < 0) return null;
    // Sample the same procedural field over the full cloud UV plane, without
    // lighting, terrain occlusion or camera projection. Not visible-sky coverage.
    const material = new THREE.ShaderMaterial({
      uniforms: source.uniforms,
      vertexShader: `varying vec2 vUv;
        void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
      fragmentShader: source.fragmentShader.slice(0, main) + `void main(){
        if(uCoverage<0.015 || uOpticalDepth<0.01){ gl_FragColor=vec4(0.0); return; }
        vec2 p=vUv*vec2(18.0,18.0);
        p += uWind*(uTime*uWindSpeed*0.000035);
        float field=0.58*noise2(p)+0.27*noise2(p*2.05+7.1)+0.15*noise2(p*4.1-3.7);
        float threshold=mix(0.91,0.36,uCoverage);
        float cloud=smoothstep(threshold,threshold+0.16,field);
        cloud*=smoothstep(0.015,0.11,uCoverage);
        // Preserve the raw field in the blue channel so the diagnostic can
        // derive an empirical inverse threshold without another GPU render.
        gl_FragColor=vec4(cloud>=0.012 ? 1.0 : 0.0,cloud,field,1.0);
      }`,
      toneMapped: false, depthTest: false, depthWrite: false
    });
    const target = new THREE.WebGLRenderTarget(128, 128);
    const geometry = new THREE.PlaneGeometry(2, 2);
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(geometry, material));
    const camera = new THREE.Camera();
    const previous = this.renderer.getRenderTarget();
    const pixels = new Uint8Array(128 * 128 * 4);
    try {
      this.renderer.setRenderTarget(target);
      this.renderer.render(scene, camera);
      this.renderer.readRenderTargetPixels(target, 0, 0, 128, 128, pixels);
      let covered = 0, density = 0;
      const fields = new Float32Array(128 * 128);
      for (let i = 0, sample = 0; i < pixels.length; i += 4, sample++) {
        covered += pixels[i] / 255;
        density += pixels[i + 1] / 255;
        fields[sample] = pixels[i + 2] / 255;
      }
      // Invert the measured field distribution for this world's requested
      // coverage. This is a diagnostic calibration only; it does not mutate
      // the live cloud material or alter the visible scene.
      const requested = THREE.MathUtils.clamp(Number(source.uniforms.uCoverage.value) || 0, 0, 0.96);
      const gate = THREE.MathUtils.smoothstep(requested, 0.015, 0.11);
      const qualifies = threshold => {
        let count = 0;
        for (let i = 0; i < fields.length; i++) {
          const x = THREE.MathUtils.clamp((fields[i] - threshold) / 0.16, 0, 1);
          const cloud = x * x * (3 - 2 * x) * gate;
          if (cloud >= 0.012) count++;
        }
        return count / fields.length;
      };
      let low = 0, high = 1;
      for (let iteration = 0; iteration < 24; iteration++) {
        const middle = (low + high) * 0.5;
        if (qualifies(middle) > requested) low = middle;
        else high = middle;
      }
      const calibratedThreshold = (low + high) * 0.5;
      return {
        coverage: covered / fields.length,
        density: density / fields.length,
        requestedCoverage: requested,
        calibratedThreshold,
        calibratedCoverage: qualifies(calibratedThreshold)
      };
    } finally {
      this.renderer.setRenderTarget(previous);
      target.dispose(); geometry.dispose(); material.dispose();
    }
  }

  copyPerformanceReport() {
    const info = { render: { ...this.renderer.info.render }, memory: { ...this.renderer.info.memory } };
    const samples = this.frameSamples;
    const sorted = [...samples].sort((a, b) => a - b);
    const averageMs = sorted.length ? sorted.reduce((sum, value) => sum + value, 0) / sorted.length : 0;
    const p95Ms = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] : 0;
    const fps = averageMs > 0 ? 1000 / averageMs : 0;
    const cloudField = this.measureCloudField();
    const report = [
      'CORE Environment Performance',
      'Environment build: CORE-WATER-ADDON-LOCAL-03',
      'Water implementation: THREE.Water local planar addon + basic distant LOD',
      'Page: ' + window.location.href,
      'Environment module: ' + import.meta.url,
      'Report time (UTC): ' + new Date().toISOString(),
      'FPS: ' + fps.toFixed(1),
      'Frame time: ' + averageMs.toFixed(2) + ' ms avg / ' + p95Ms.toFixed(2) + ' ms p95',
      'Draw calls: ' + info.render.calls,
      'Triangles: ' + info.render.triangles,
      'Water rendering: ' + (this.terrain.waterEnabled ? 'on' : 'off'),
      'Terrain triangle breakdown: ' + JSON.stringify(this.terrain.metrics?.triangleBreakdown ?? null),
      'Terrain mesh visibility: ' + JSON.stringify(this.terrain.metrics?.streamVisibility ?? null),
      'Terrain stream state: ' + JSON.stringify({ center: [this.terrain.centerChunkX, this.terrain.centerChunkZ], pending: this.terrain.pendingStreamTasks, pendingDistantRings: this.terrain.pendingDistantRings?.length ?? 0 }),
      'Terrain stream diagnostics: ' + JSON.stringify((() => {
        const diagnostics = this.terrain.streamDiagnostics ?? {};
        const recent = Array.isArray(diagnostics.recent) ? diagnostics.recent : [];
        const slowest = [...recent].sort((a, b) => (Number(b.totalMs) || 0) - (Number(a.totalMs) || 0)).slice(0, 12);
        return { last: diagnostics.last ?? null, maximum: diagnostics.maximum ?? {}, recentCount: recent.length, slowest };
      })()),
      'Geometries: ' + info.memory.geometries,
      'Textures: ' + info.memory.textures,
      'Last chunk stream: ' + this.terrain.lastStreamBuildMs.toFixed(2) + ' ms',
      'Maximum chunk stream: ' + this.terrain.maxStreamBuildMs.toFixed(2) + ' ms',
      'Chunks created/removed: ' + this.terrain.lastStreamChunksCreated + '/' + this.terrain.lastStreamChunksRemoved,
      'Pending terrain tasks: ' + this.terrain.pendingStreamTasks,
      'Environment contract: schema ' + String(this.worldData?.schema_version ?? 'unknown') + ' / v' + String(this.worldData?.environment_contract?.version ?? 'unknown'),
      'Environment fingerprint: ' + String(this.worldData?.environment_contract?.fingerprint ?? 'missing'),
      'Geography fingerprint: ' + String(this.worldData?.geography?.generation_fingerprint ?? 'missing'),
      'Geography water hexes: ' + String(this.worldData?.geography?.map?.water_hex_count ?? 'unknown') + ' / ' + String(this.worldData?.geography?.map?.hex_count ?? 'unknown'),
      'Atmosphere profile: ' + String(this.worldData?.environment?.atmosphere_model?.classification ?? 'unknown') + ' · code ' + String(this.worldData?.environment?.atmosphere_code ?? 'unknown'),
      'Atmosphere composition: ' + String(this.worldData?.environment?.atmosphere_model?.composition_family ?? 'unknown'),
      'Surface hydrographics: ' + String(this.worldData?.environment?.surface_hydrographics_fraction ?? 'unknown') + ' · water allowed ' + String(this.worldData?.environment?.surface_water_allowed ?? 'unknown'),
      'Terrain algorithm: ' + String(this.worldData?.terrain?.generator?.parameters?.algorithm ?? 'unknown'),
      'World UWP: ' + (this.worldData?.world?.uwp ?? 'unknown'),
      'World seed: ' + (this.worldData?.universe?.seed ?? 'unknown'),
      'Terrain detail: ' + (this.value('detail') ?? 'unknown'),
      ...(this.grounded && this.actor ? [
        'Traversal: ' + (this.swimming ? 'swimming' : 'walking'),
        'Actor Y: ' + this.actor.position.y.toFixed(3) + ' m',
        'Sampled ground Y: ' + this.terrain.groundHeightAt(this.actor.position.x, this.actor.position.z).toFixed(3) + ' m',
        'Actor minus ground: ' + (this.actor.position.y - this.terrain.groundHeightAt(this.actor.position.x, this.actor.position.z)).toFixed(3) + ' m',
        'Waterline Y: ' + this.swimWaterline(this.actor.position.x, this.actor.position.z).toFixed(3) + ' m'
      ] : []),
      'Solar telemetry: ' + JSON.stringify(this.solarTelemetry || {}),
      'Climate energy: ' + JSON.stringify(this.worldData?.climate?.parameters?.stellar_energy || {}),
      'Cloud field coverage (UV sample): ' + (cloudField ? cloudField.coverage.toFixed(3) : 'unknown'),
      'Cloud field mean density (UV sample): ' + (cloudField ? cloudField.density.toFixed(3) : 'unknown'),
      'Cloud requested coverage: ' + (cloudField ? cloudField.requestedCoverage.toFixed(3) : 'unknown'),
      'Cloud calibrated threshold (UV sample): ' + (cloudField ? cloudField.calibratedThreshold.toFixed(4) : 'unknown'),
      'Cloud calibrated coverage (UV sample): ' + (cloudField ? cloudField.calibratedCoverage.toFixed(3) : 'unknown'),
      'Cloud coverage baseline: ' + String(this.cloudModel?.coverage_baseline_fraction ?? 'unknown'),
      'Cloud coverage heat adjustment: ' + String(this.cloudModel?.coverage_heat_adjustment ?? 'unknown'),
      'Cloud coverage model: ' + String(this.cloudModel?.coverage_fraction ?? 'unknown'),
      'Cloud coverage shader: ' + String(this.clouds?.material?.uniforms?.uCoverage?.value ?? 'unknown'),
      'Climate mean: ' + String(this.worldData?.climate?.parameters?.mean_surface_temperature_c ?? 'unknown') + ' C',
      ...(this.terrain?.sampleSurfaceTemperature && (this.actor?.position || this.camera?.position) ? [
        'Local terrain temperature: ' + this.terrain.sampleSurfaceTemperature((this.actor?.position || this.camera.position).x, (this.actor?.position || this.camera.position).z, this.terrain.sampleHeight((this.actor?.position || this.camera.position).x, (this.actor?.position || this.camera.position).z)).toFixed(1) + ' C',
        'Local terrain moisture: ' + this.terrain.sampleMoisture((this.actor?.position || this.camera.position).x, (this.actor?.position || this.camera.position).z).toFixed(3),
        ...(() => {
          const p = this.actor?.position || this.camera.position;
          const m = this.terrain.sampleMoistureComponents(p.x, p.z);
          return [
            'Terrain moisture before heat: ' + m.before.toFixed(3),
            'Terrain moisture after heat: ' + m.after.toFixed(3),
            'Terrain heat drying factor: ' + m.heatDrying.toFixed(3)
          ];
        })()
      ] : []),
      'Solar light intensity: ' + this.sun.intensity + ' · eclipse: ' + this.solarEclipseObscuration + ' · disc visible: ' + this.sunDisc.visible + ' · underwater: ' + this.underwater,
      'Viewport: ' + this.renderer.domElement.width + 'x' + this.renderer.domElement.height,
      'Pixel ratio: ' + this.renderer.getPixelRatio(),
      'User agent: ' + navigator.userAgent
    ].join('\\n');
    const button = this.element('perf-copy');
    const copied = () => {
      if (!button) return;
      button.textContent = 'COPIED';
      window.setTimeout(() => { if (button.isConnected) button.textContent = 'COPY'; }, 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(report).then(copied).catch(() => this.copyPerformanceFallback(report, button));
    } else {
      this.copyPerformanceFallback(report, button);
    }
  }

  copyPerformanceFallback(report, button) {
    const field = document.createElement('textarea');
    field.value = report;
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    let success = false;
    try { success = document.execCommand('copy'); } catch (_) {}
    field.remove();
    if (button) {
      button.textContent = success ? 'COPIED' : 'COPY FAILED';
      window.setTimeout(() => { if (button.isConnected) button.textContent = 'COPY'; }, 1800);
    }
  }

  recordPerformance(now, frameMs) {
    frameMs = Math.max(0, frameMs);
    this.frameSamples.push(frameMs);
    if (this.frameSamples.length > 120) this.frameSamples.shift();
    if (now - this.lastStatsUpdate < 300) return;
    this.lastStatsUpdate = now;

    const sorted = [...this.frameSamples].sort((a, b) => a - b);
    const averageMs = sorted.length ? sorted.reduce((sum, value) => sum + value, 0) / sorted.length : 0;
    const p95Ms = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] : 0;
    const fps = averageMs > 0 ? 1000 / averageMs : 0;
    const info = this.renderer.info;
    const set = (id, value) => {
      const node = this.element(id);
      if (node) node.textContent = value;
    };
    set('perf-fps', fps.toFixed(0));
    set('perf-frame', averageMs.toFixed(1) + ' ms avg · ' + p95Ms.toFixed(1) + ' ms p95');
    set('perf-draw', info.render.calls.toLocaleString() + ' calls · ' + info.render.triangles.toLocaleString() + ' tris');
    set('perf-memory', info.memory.geometries.toLocaleString() + ' geo · ' + info.memory.textures.toLocaleString() + ' tex');
    set('perf-stream', this.terrain.lastStreamBuildMs.toFixed(1) + ' ms · +' + this.terrain.lastStreamChunksCreated + ' / −' + this.terrain.lastStreamChunksRemoved + ' · ' + this.terrain.pendingStreamTasks + ' pending');
  }

  dispose() {
    this.disposed = true;
    this.resizeObserver?.disconnect();
    window.removeEventListener('keydown', this.handleMovementKeyDown, true);
    window.removeEventListener('keyup', this.handleMovementKeyUp, true);
    window.removeEventListener('blur', this.handleMovementBlur);
    document.removeEventListener('visibilitychange', this.handleMovementBlur);
    this.keys.clear();
    if (this.actor) {
      this.scene.remove(this.actor);
      this.actor.traverse(obj => { obj.geometry?.dispose(); obj.material?.dispose(); });
    }
    this.terrain.dispose();
    this.sky?.geometry.dispose(); this.sky?.material.dispose();
    this.clouds?.geometry.dispose(); this.clouds?.material.dispose();
    this.sunDisc?.geometry.dispose(); this.sunDisc?.material.dispose();
    this.scene.remove(this.moonlight, this.moonlight?.target);
    this.stars?.geometry.dispose(); this.stars?.material.dispose();
    this.moons?.forEach(moon => { moon.geometry.dispose(); moon.material.dispose(); });
    this.moonGroup?.clear();
    this.systemBodyGroup?.traverse(obj => { if (obj.isMesh) { obj.geometry?.dispose(); obj.material?.dispose(); } });
    this.systemBodyGroup?.clear();
    this.companionMeshes?.forEach(mesh => { mesh.geometry.dispose(); mesh.material.dispose(); });
    this.companionGroup?.clear();
    this.reflectionTarget?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
