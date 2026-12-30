import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Soft & organic real-time 3D sculptural scene in Three.js.
 * - mode="watch": Sculpted minimalist luxury wristwatch floating above an organic travertine pebble + drifting frosted glass orbs.
 * - mode="shoe": Sculptural organic footwear silhouette (curved sole + suede upper form) floating above a warm stone plinth.
 */
export default function OrganicSculpture3D({ mode = 'watch', scrollSpin = false }) {
  const mountRef = useRef(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 520;
    const height = container.clientHeight || 520;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 6.4);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    // Soft studio environment lighting for silky satin reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    scene.environmentIntensity = 0.72;

    // Warm diffused studio lights
    const ambient = new THREE.AmbientLight(0xfff7ec, 0.75);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
    keyLight.position.set(4.5, 6, 5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd9e4ec, 0.95);
    rimLight.position.set(-5, 3, -4);
    scene.add(rimLight);

    const warmFill = new THREE.PointLight(0xdab88e, 1.4, 14);
    warmFill.position.set(0, -2.5, 3);
    scene.add(warmFill);

    // Root sculpture group
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Materials
    const champagneGold = new THREE.MeshStandardMaterial({
      color: 0xd5b58d,
      metalness: 0.88,
      roughness: 0.24,
    });

    const brushedTitanium = new THREE.MeshStandardMaterial({
      color: 0x3b3d42,
      metalness: 0.72,
      roughness: 0.36,
    });

    const ivoryDialMat = new THREE.MeshStandardMaterial({
      color: 0xf6f1e7,
      metalness: 0.08,
      roughness: 0.45,
    });

    const taupeLeather = new THREE.MeshStandardMaterial({
      color: 0x7a6859,
      metalness: 0.04,
      roughness: 0.78,
    });

    const travertineStone = new THREE.MeshStandardMaterial({
      color: 0xe7dfd1,
      metalness: 0.02,
      roughness: 0.86,
    });

    const sandSuede = new THREE.MeshStandardMaterial({
      color: 0xd7c5ae,
      metalness: 0.03,
      roughness: 0.88,
    });

    const creamSole = new THREE.MeshStandardMaterial({
      color: 0xf4efe5,
      metalness: 0.04,
      roughness: 0.55,
    });

    const sapphireGlass = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      roughness: 0.05,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      reflectivity: 0.9,
    });

    const frostedOrbMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7efe3,
      roughness: 0.22,
      metalness: 0.05,
      transmission: 0.45,
      transparent: true,
      opacity: 0.76,
      clearcoat: 0.7,
    });

    // Organic travertine pebble pedestal (echoing the watch-on-puck silhouette, softened)
    const pebbleGeo = new THREE.SphereGeometry(1.55, 64, 48);
    pebbleGeo.scale(1.18, 0.24, 1.02);
    const pebble = new THREE.Mesh(pebbleGeo, travertineStone);
    pebble.position.set(0, -1.35, 0);
    rootGroup.add(pebble);

    // Subtle champagne halo ring around the pebble
    const haloGeo = new THREE.TorusGeometry(1.92, 0.012, 16, 100);
    const halo = new THREE.Mesh(haloGeo, champagneGold);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, -1.33, 0);
    rootGroup.add(halo);

    // Floating object group
    const heroObj = new THREE.Group();
    rootGroup.add(heroObj);

    let hourHand = null;
    let minuteHand = null;
    let secondHand = null;

    if (mode === 'watch') {
      // Sculpted Watch Case
      const watchGroup = new THREE.Group();
      watchGroup.rotation.x = -0.18;
      watchGroup.rotation.y = -0.35;
      watchGroup.position.y = 0.28;
      heroObj.add(watchGroup);

      // Main cylindrical case
      const caseBody = new THREE.Mesh(
        new THREE.CylinderGeometry(1.06, 1.02, 0.26, 72),
        champagneGold
      );
      caseBody.rotation.x = Math.PI / 2;
      watchGroup.add(caseBody);

      // Soft rounded bezel
      const bezel = new THREE.Mesh(
        new THREE.TorusGeometry(1.01, 0.085, 32, 80),
        champagneGold
      );
      bezel.position.z = 0.12;
      watchGroup.add(bezel);

      // Caseback
      const caseBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 0.9, 0.08, 64),
        brushedTitanium
      );
      caseBack.rotation.x = Math.PI / 2;
      caseBack.position.z = -0.13;
      watchGroup.add(caseBack);

      // Warm ivory dial
      const dial = new THREE.Mesh(
        new THREE.CircleGeometry(0.96, 64),
        ivoryDialMat
      );
      dial.position.z = 0.135;
      watchGroup.add(dial);

      // Minimalist gold hour markers
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2;
        const isCardinal = i % 3 === 0;
        const marker = new THREE.Mesh(
          new THREE.BoxGeometry(isCardinal ? 0.032 : 0.016, isCardinal ? 0.14 : 0.08, 0.015),
          champagneGold
        );
        const r = 0.78;
        marker.position.set(Math.sin(angle) * r, Math.cos(angle) * r, 0.145);
        marker.rotation.z = -angle;
        watchGroup.add(marker);
      }

      // Hands pivot groups
      const handsOriginZ = 0.16;

      hourHand = new THREE.Group();
      hourHand.position.z = handsOriginZ;
      const hourMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.036, 0.48, 0.014),
        brushedTitanium
      );
      hourMesh.position.y = 0.2;
      hourHand.add(hourMesh);
      watchGroup.add(hourHand);

      minuteHand = new THREE.Group();
      minuteHand.position.z = handsOriginZ + 0.016;
      const minMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, 0.68, 0.012),
        brushedTitanium
      );
      minMesh.position.y = 0.29;
      minuteHand.add(minMesh);
      watchGroup.add(minuteHand);

      secondHand = new THREE.Group();
      secondHand.position.z = handsOriginZ + 0.03;
      const secMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.01, 0.76, 0.008),
        champagneGold
      );
      secMesh.position.y = 0.3;
      secondHand.add(secMesh);
      watchGroup.add(secondHand);

      // Center pin
      const centerPin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.04, 24),
        champagneGold
      );
      centerPin.rotation.x = Math.PI / 2;
      centerPin.position.z = handsOriginZ + 0.02;
      watchGroup.add(centerPin);

      // Domed Sapphire Crystal
      const glassGeo = new THREE.SphereGeometry(0.98, 48, 32, 0, Math.PI * 2, 0, Math.PI * 0.24);
      const glass = new THREE.Mesh(glassGeo, sapphireGlass);
      glass.rotation.x = Math.PI / 2;
      glass.position.z = -0.68;
      watchGroup.add(glass);

      // Crown on right side
      const crown = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.15, 28),
        champagneGold
      );
      crown.rotation.z = Math.PI / 2;
      crown.position.set(1.13, 0, 0);
      watchGroup.add(crown);

      // Sculpted Lugs (4 corners)
      const lugPositions = [
        [-0.48, 1.04],
        [0.48, 1.04],
        [-0.48, -1.04],
        [0.48, -1.04],
      ];
      lugPositions.forEach(([lx, ly]) => {
        const lug = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.07, 0.28, 8, 16),
          champagneGold
        );
        lug.position.set(lx, ly, -0.02);
        lug.rotation.x = ly > 0 ? 0.25 : -0.25;
        watchGroup.add(lug);
      });

      // Curved Soft Leather Strap (top & bottom organic curves)
      const topStrapCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.98, -0.04),
        new THREE.Vector3(0, 1.48, -0.22),
        new THREE.Vector3(0, 1.78, -0.68),
      ]);
      const botStrapCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.98, -0.04),
        new THREE.Vector3(0, -1.48, -0.22),
        new THREE.Vector3(0, -1.78, -0.68),
      ]);

      const strapShape = new THREE.Shape();
      const sw = 0.42;
      const st = 0.06;
      strapShape.moveTo(-sw, -st);
      strapShape.lineTo(sw, -st);
      strapShape.quadraticCurveTo(sw + 0.03, 0, sw, st);
      strapShape.lineTo(-sw, st);
      strapShape.quadraticCurveTo(-sw - 0.03, 0, -sw, -st);

      const topStrapGeo = new THREE.ExtrudeGeometry(strapShape, {
        steps: 24,
        bevelEnabled: false,
        extrudePath: topStrapCurve,
      });
      const botStrapGeo = new THREE.ExtrudeGeometry(strapShape, {
        steps: 24,
        bevelEnabled: false,
        extrudePath: botStrapCurve,
      });

      watchGroup.add(new THREE.Mesh(topStrapGeo, taupeLeather));
      watchGroup.add(new THREE.Mesh(botStrapGeo, taupeLeather));
    } else {
      // Sculptural Organic Shoe Form (Minimalist Luxury Sneaker Last)
      const shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, -0.15, 0);
      shoeGroup.rotation.y = -0.55;
      shoeGroup.rotation.z = 0.06;
      heroObj.add(shoeGroup);

      // Sculpted curved sole
      const soleCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.35, -0.18, 0),
        new THREE.Vector3(-0.45, -0.24, 0),
        new THREE.Vector3(0.55, -0.22, 0),
        new THREE.Vector3(1.42, -0.05, 0),
      ]);
      const soleTube = new THREE.Mesh(
        new THREE.TubeGeometry(soleCurve, 40, 0.36, 24, false),
        creamSole
      );
      soleTube.scale.set(1, 0.52, 1.38);
      shoeGroup.add(soleTube);

      // Organic suede upper (sculpted soft silhouette)
      const upperMain = new THREE.Mesh(
        new THREE.SphereGeometry(0.95, 48, 36),
        sandSuede
      );
      upperMain.scale.set(1.38, 0.62, 0.62);
      upperMain.position.set(0.08, 0.16, 0);
      shoeGroup.add(upperMain);

      // Heel collar sculpture
      const heelCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.54, 0.78, 40),
        sandSuede
      );
      heelCollar.position.set(-0.76, 0.46, 0);
      heelCollar.rotation.z = 0.16;
      heelCollar.scale.set(1.05, 1, 0.92);
      shoeGroup.add(heelCollar);

      // Champagne metallic heel accent bar
      const heelAccent = new THREE.Mesh(
        new THREE.TorusGeometry(0.43, 0.022, 16, 48),
        champagneGold
      );
      heelAccent.rotation.x = Math.PI / 2;
      heelAccent.position.set(-0.82, 0.82, 0);
      shoeGroup.add(heelAccent);

      // Soft sculpted lace bands
      for (let i = 0; i < 3; i++) {
        const lace = new THREE.Mesh(
          new THREE.TorusGeometry(0.36 - i * 0.04, 0.025, 12, 32, Math.PI),
          creamSole
        );
        lace.position.set(0.12 + i * 0.24, 0.36 - i * 0.07, 0);
        lace.rotation.y = Math.PI / 2;
        lace.rotation.x = -0.35;
        shoeGroup.add(lace);
      }
    }

    // Organic drifting frosted glass orbs
    const orbs = [
      { r: 0.24, pos: [-1.75, 0.95, -0.6], speed: 0.75, phase: 0 },
      { r: 0.15, pos: [1.72, 1.15, -0.3], speed: 1.05, phase: 1.8 },
      { r: 0.19, pos: [1.55, -0.55, 0.65], speed: 0.85, phase: 3.2 },
    ].map((cfg) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(cfg.r, 32, 32), frostedOrbMat);
      mesh.position.set(...cfg.pos);
      rootGroup.add(mesh);
      return { mesh, base: new THREE.Vector3(...cfg.pos), ...cfg };
    });

    // Pointer interaction (soft magnetic parallax + gentle drag)
    const target = { rotX: 0, rotY: 0 };
    const current = { rotX: 0, rotY: 0 };
    let isDragging = false;
    let prevX = 0;
    let dragOffsetY = 0;

    const onPointerMove = (e) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      target.rotY = nx * 0.42;
      target.rotX = ny * 0.22;

      if (isDragging) {
        dragOffsetY += (e.clientX - prevX) * 0.008;
        prevX = e.clientX;
      }
    };

    const onPointerDown = (e) => {
      isDragging = true;
      prevX = e.clientX;
    };

    const onPointerUp = () => {
      isDragging = false;
    };

    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 520;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Animation loop
    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      // Organic breathing levitation
      heroObj.position.y = Math.sin(t * 1.15) * 0.11;
      heroObj.rotation.z = Math.sin(t * 0.7) * 0.03;

      // Scroll-driven soft rotation if enabled
      let scrollAngle = 0;
      if (scrollSpin) {
        const rect = container.getBoundingClientRect();
        const progress = (window.innerHeight - rect.top) / (window.innerHeight + rect.height);
        scrollAngle = (progress - 0.5) * 1.5;
      }

      // Smooth damped interpolation
      current.rotX += (target.rotX - current.rotX) * 0.05;
      current.rotY += (target.rotY + dragOffsetY + scrollAngle - current.rotY) * 0.05;

      rootGroup.rotation.x = current.rotX;
      rootGroup.rotation.y = current.rotY + Math.sin(t * 0.35) * 0.14;

      // Drift frosted orbs
      orbs.forEach((o) => {
        o.mesh.position.y = o.base.y + Math.sin(t * o.speed + o.phase) * 0.16;
        o.mesh.position.x = o.base.x + Math.cos(t * o.speed * 0.7 + o.phase) * 0.08;
      });

      // Real-time sweeping clock hands
      if (hourHand && minuteHand && secondHand) {
        const now = new Date();
        const sec = now.getSeconds() + now.getMilliseconds() / 1000;
        const min = now.getMinutes() + sec / 60;
        const hr = (now.getHours() % 12) + min / 60;
        secondHand.rotation.z = -(sec / 60) * Math.PI * 2;
        minuteHand.rotation.z = -(min / 60) * Math.PI * 2;
        hourHand.rotation.z = -(hr / 12) * Math.PI * 2;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', handleResize);
      envTexture.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [mode, scrollSpin]);

  return (
    <div
      ref={mountRef}
      style={{
        width: '100%',
        height: '100%',
        cursor: 'grab',
        position: 'relative',
        zIndex: 2,
      }}
      aria-label="Présentation 3D interactive Luxy"
    />
  );
}
