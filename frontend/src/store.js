
import * as THREE from "three";
import { RoundedBoxGeometry } from
  "three/addons/geometries/RoundedBoxGeometry.js";
import { gsap } from "gsap";

export function createStore(container) {

  // SCENE
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#f5ede0");
  scene.fog = new THREE.Fog("#f5ede0", 45, 100);

  const camera = new THREE.PerspectiveCamera(
    36,
    window.innerWidth / window.innerHeight,
    0.1,
    200
  );

  camera.position.set(20, 18, 25);

  const target = new THREE.Vector3(0, 1.2, 0);

  const renderer = new THREE.WebGLRenderer({
    antialias: true
  });

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 2)
  );

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  container.appendChild(renderer.domElement);

  // LIGHTING

  scene.add(
    new THREE.HemisphereLight(
      "#ffffff",
      "#b8ad92",
      2.5
    )
  );

  const sunlight = new THREE.DirectionalLight(
    "#fff0d8", 3.5
  );

  sunlight.position.set(-12, 25, 15);
  sunlight.castShadow = true;

  sunlight.shadow.mapSize.set(2048, 2048);

  sunlight.shadow.camera.left = -25;
  sunlight.shadow.camera.right = 25;
  sunlight.shadow.camera.top = 25;
  sunlight.shadow.camera.bottom = -25;

  sunlight.shadow.normalBias = 0.03;

  scene.add(sunlight);

  // COLOR PALETTE

  const colors = {
    cream: "#f1e6d4",
    white: "#fff8ed",
    sage: "#a8b88b",
    olive: "#778b52",
    forest: "#42583a",
    peach: "#e2aa7d",
    pink: "#dca6a3",
    wood: "#c5a687",
    blue: "#a6c2c5",
    dark: "#51443a"
  };

  const materials = new Map();

  function material(color) {

    if (!materials.has(color)) {
      materials.set(
        color,
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.78
        })
      );
    }

    return materials.get(color);
  }

  // GEOMETRY HELPERS

  function box(w, h, d, color, x, y, z, parent = scene) {

    const radius = Math.min(0.08, w / 4, h / 4, d / 4);

    const mesh = new THREE.Mesh(
      new RoundedBoxGeometry(w, h, d, 2, radius),
      material(color)
    );

    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    parent.add(mesh);

    return mesh;
  }

  function cylinder(
    rt, rb, height, color,
    x, y, z, parent = scene
  ) {

    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(rt, rb, height, 24),
      material(color)
    );

    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    parent.add(mesh);

    return mesh;
  }

  function sphere(
    radius, color,
    x, y, z,
    parent = scene
  ) {

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 20, 16),
      material(color)
    );

    mesh.position.set(x, y, z);
    mesh.castShadow = true;

    parent.add(mesh);

    return mesh;
  }

  // TEXT LABEL

  function sign(text, width, height, bg, fg) {

    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 256;

    const ctx = canvas.getContext("2d");

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = fg;
    ctx.font = "bold 68px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillText(
      text,
      512,
      128,
      940
    );

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    return new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({
        map: texture,
        side: THREE.DoubleSide
      })
    );
  }

  // STORE FLOOR

  const store = new THREE.Group();
  scene.add(store);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    material("#e9dfcf")
  );

  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.35;
  ground.receiveShadow = true;

  scene.add(ground);

  box(
    24, 0.35, 17,
    colors.sage,
    0, -0.17, 0, store
  );

  box(
    23.6, 0.15, 16.6,
    colors.cream,
    0, 0.05, 0, store
  );

  // BACK WALL

  box(
    24, 6.7, 0.35,
    colors.white,
    0, 3.35, -8.3,
    store
  );

  box(
    24, 0.25, 0.5,
    colors.peach,
    0, 6.7, -8.3,
    store
  );

  const storeSign = sign(
    "EVERYDAY STORE",
    8, 1.25,
    colors.olive,
    "#fffdf3"
  );

  storeSign.position.set(0, 5.9, -8.1);
  store.add(storeSign);

  // PRODUCT MODEL

  function product(type, color, symbol = "") {

    const group = new THREE.Group();

    if (type === "bottle") {

      cylinder(
        0.15, 0.19, 0.57,
        color, 0, 0.285, 0, group
      );

      cylinder(
        0.1, 0.1, 0.15,
        colors.white,
        0, 0.645, 0, group
      );

      box(
        0.25, 0.24, 0.035,
        colors.white,
        0, 0.29, 0.17, group
      );

    } else if (type === "jar") {

      cylinder(
        0.25, 0.25, 0.3,
        color,
        0, 0.15, 0, group
      );

      cylinder(
        0.26, 0.26, 0.09,
        colors.white,
        0, 0.34, 0, group
      );

    } else if (type === "detergent") {

      box(
        0.43, 0.63, 0.28,
        color,
        0, 0.315, 0, group
      );

      cylinder(
        0.1, 0.1, 0.13,
        colors.white,
        0.06, 0.69, 0, group
      );

      box(
        0.3, 0.3, 0.03,
        colors.white,
        0, 0.32, 0.15, group
      );

    } else if (type === "shirt") {

      box(
        0.38, 0.48, 0.13,
        color, 0, 0.31, 0, group
      );

      box(
        0.16, 0.28, 0.13,
        color, -0.25, 0.37, 0, group
      ).rotation.z = 0.25;

      box(
        0.16, 0.28, 0.13,
        color, 0.25, 0.37, 0, group
      ).rotation.z = -0.25;

    } else if (type === "folded") {

      box(
        0.42, 0.12, 0.34,
        color, 0, 0.08, 0, group
      );

      box(
        0.42, 0.12, 0.34,
        colors.white, 0, 0.2, 0, group
      );

      box(
        0.42, 0.12, 0.34,
        color, 0, 0.32, 0, group
      );

    } else if (type === "washer") {

      box(
        0.54, 0.62, 0.38,
        colors.white, 0, 0.31, 0, group
      );

      const door = new THREE.Mesh(
        new THREE.CircleGeometry(0.17, 32),
        new THREE.MeshStandardMaterial({
          color: "#667d70",
          roughness: 0.38
        })
      );
      door.position.set(0, 0.29, 0.198);
      group.add(door);

      const doorRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.18, 0.025, 10, 32),
        material("#b3c39a")
      );
      doorRing.position.set(0, 0.29, 0.205);
      group.add(doorRing);

      cylinder(
        0.035, 0.035, 0.025,
        colors.olive, 0.19, 0.51, 0.2, group
      );

    } else if (type === "container") {

      box(
        0.65, 0.27, 0.5,
        colors.white,
        0, 0.135, 0, group
      );

      box(
        0.69, 0.08, 0.54,
        color,
        0, 0.31, 0, group
      );

    } else {

      box(
        0.36, 0.58, 0.25,
        color,
        0, 0.29, 0, group
      );

      box(
        0.25, 0.23, 0.02,
        colors.white,
        0, 0.28, 0.135, group
      );
    }

    if (symbol) {
      const labelY = type === "container" ? 0.18 : 0.3;
      const stickerZ =
        type === "container" ? 0.275
          : type === "shirt" ? 0.075
            : type === "folded" ? 0.18
              : type === "washer" ? 0.205
                : 0.205;
      const labelZ =
        type === "container" ? 0.291
          : type === "shirt" ? 0.09
            : type === "folded" ? 0.195
              : type === "washer" ? 0.23
                : 0.221;
      const sticker = box(
        type === "container" ? 0.28 : 0.23,
        0.17,
        0.025,
        colors.white,
        0,
        labelY,
        stickerZ,
        group
      );
      sticker.castShadow = false;
      const symbolLabel = sign(
        symbol,
        type === "container" ? 0.23 : 0.19,
        0.12,
        colors.white,
        colors.forest
      );
      symbolLabel.position.set(
        0,
        labelY,
        labelZ
      );
      group.add(symbolLabel);
    }

    return group;
  }

  // STORE SHELVES

  function shelf(title, x, z, type, accent, area) {

    const group = new THREE.Group();
    group.position.set(x, 0.13, z);

    store.add(group);

    const width = 5.7;
    const height = 4.6;
    const depth = 1.5;

    // Back panel
    box(
      width, height, 0.25,
      accent,
      0, height / 2, -0.65, group
    );

    // Side panels
    [-1, 1].forEach(side => {
      box(
        0.22, height, depth,
        colors.cream,
        side * width / 2,
        height / 2,
        0,
        group
      );
    });

    // Bottom cabinet
    box(
      width, 0.55, depth,
      colors.wood,
      0, 0.28, 0,
      group
    );

    // Header
    box(
      width, 0.8, depth,
      accent,
      0, 4.3, 0,
      group
    );

    const header = sign(
      title, 5.25, 0.65,
      accent, colors.forest
    );

    header.position.set(0, 4.3, 0.765);
    group.add(header);

    const palette = [
      colors.sage,
      colors.peach,
      colors.pink,
      colors.white,
      colors.blue
    ];

    for (let row = 0; row < 3; row++) {

      const y = 0.8 + row * 1.05;

      box(
        width, 0.13, depth,
        colors.white,
        0, y, 0, group
      );

      for (let col = 0; col < 8; col++) {

        let selectedType =
          type === "bottle" && col % 3 === 0 ? "jar" : type;
        if (area === 2) {
          if (row === 1) {
            selectedType = col % 2 === 0 ? "folded" : "shirt";
          } else if (row === 2 && col === 0) {
            selectedType = "washer";
          }
        }

        const symbol = row === 1 && col === 1
          ? area === 1 ? "PAO" : area === 2 ? "30°" : area === 3 ? "↑" : ""
          : "";
        const item = product(
          selectedType,
          palette[(row + col) % palette.length],
          symbol
        );

        item.position.set(
          -2.3 + col * 0.65,
          y + 0.07,
          0.2
        );

        group.add(item);
      }
    }

    return group;
  }

  const skincare = shelf(
    "Skincare & Kosmetik",
    -7.4, -5.7,
    "bottle", "#e6c2a6", 1
  );

  const laundry = shelf(
    "Laundry & Clothing",
    0, -5.7,
    "detergent", "#c6d0ac", 2
  );

  const kitchen = shelf(
    "Packaging & Handling",
    7.4, -5.7,
    "container", "#e6c99c", 3
  );

  // RECYCLE STATION

  const recycling = new THREE.Group();
  recycling.position.set(8, 0.13, 3);

  store.add(recycling);

  box(
    5.2, 3.6, 0.25,
    colors.sage,
    0, 1.8, -0.9,
    recycling
  );

  const recyclingSign = sign(
    "Pojok Daur Ulang",
    4.8, 0.9,
    colors.sage, "#ffffff"
  );

  recyclingSign.position.set(0, 2.9, -0.75);
  recycling.add(recyclingSign);

  [
    colors.olive,
    colors.cream,
    colors.peach
  ].forEach((color, i) => {

    const x = -1.5 + i * 1.5;

    box(
      1.25, 1.65, 1.3,
      color,
      x, 0.825, 0,
      recycling
    );

    box(
      1.35, 0.18, 1.4,
      color,
      x, 1.72, 0,
      recycling
    );

    box(
      0.84, 0.025, 0.76,
      colors.dark,
      x, 1.82, 0,
      recycling
    );

    const icon = sign(
      "♻", 0.65, 0.65,
      color, "#ffffff"
    );

    icon.position.set(x, 0.95, 0.66);
    recycling.add(icon);
  });

  // SCANNER STATION

  const scanner = new THREE.Group();
  scanner.position.set(-0.3, 0.13, 3);

  store.add(scanner);

  box(
    3.5, 4.9, 0.55,
    colors.wood,
    0, 2.45, -0.65, scanner
  );

  box(
    3.5, 0.9, 0.65,
    colors.olive,
    0, 4.45, -0.65, scanner
  );

  const scannerSign = sign(
    "LABELSCAN",
    3.1, 0.65,
    colors.olive, "#ffffff"
  );

  scannerSign.position.set(0, 4.45, -0.305);
  scanner.add(scannerSign);

  // Kiosk display
  box(
    2.15, 1.85, 0.2,
    colors.dark,
    0, 2.95, -0.25, scanner
  );

  const screen = sign(
    "SCAN SYMBOL",
    1.9, 1.55,
    "#334b38", "#c5f8ac"
  );

  screen.position.set(0, 2.95, -0.14);
  scanner.add(screen);

  // Scanner podium
  box(
    2.7, 1.55, 2.2,
    colors.wood,
    0, 0.775, 0.7, scanner
  );

  box(
    2.85, 0.17, 2.35,
    colors.white,
    0, 1.6, 0.7, scanner
  );

  // Emissive material
  const glowMaterial = new THREE.MeshStandardMaterial({
    color: "#b5ffb0",
    emissive: "#66ff88",
    emissiveIntensity: 2.5
  });

  const scanRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.83, 0.035, 12, 64),
    glowMaterial
  );

  scanRing.rotation.x = -Math.PI / 2;
  scanRing.position.set(0, 1.71, 0.7);

  scanner.add(scanRing);

  // Product being scanned

  const scanProduct = product("jar", colors.sage);
  scanProduct.scale.setScalar(1.7);
  scanProduct.position.set(0, 1.7, 0.7);

  scanner.add(scanProduct);

  const scanLight = new THREE.PointLight(
    "#aaffaa",
    2.5,
    4
  );

  scanLight.position.set(0, 2.3, 0.7);
  scanner.add(scanLight);

  // Animated scanning beam

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.82, 0.82, 0.015, 48),
    new THREE.MeshBasicMaterial({
      color: "#aaffac",
      transparent: true,
      opacity: 0.25,
      depthWrite: false
    })
  );

  beam.position.set(0, 1.8, 0.7);
  scanner.add(beam);

  // DECORATIVE PLANTS

  function plant(x, z, scale = 1) {

    const group = new THREE.Group();
    group.position.set(x, 0.13, z);
    group.scale.setScalar(scale);

    cylinder(
      0.37, 0.28, 0.65,
      colors.wood,
      0, 0.325, 0, group
    );

    cylinder(
      0.025, 0.025, 1.2,
      colors.olive,
      0, 1.15, 0, group
    );

    for (let i = 0; i < 7; i++) {

      const angle = i * 2.4;

      const leaf = sphere(
        0.26,
        i % 2 ? colors.sage : colors.olive,
        Math.cos(angle) * 0.3,
        0.9 + i * 0.12,
        Math.sin(angle) * 0.3,
        group
      );

      leaf.scale.set(1.5, 0.45, 0.8);
      leaf.rotation.z = Math.cos(angle) * 0.5;
      leaf.rotation.y = angle;
    }

    store.add(group);
  }

  plant(-11, -3, 1.1);
  plant(-3.9, -5, 0.85);
  plant(3.9, -5, 0.85);
  plant(11, -3, 1);
  plant(2, 3.2, 0.8);
  plant(-9, 5, 1.2);

  // AMBIENT SHOPPERS

  function character(x, z, shirt) {
    const person = new THREE.Group();
    const skin = "#dbb494";
    box(0.65, 0.85, 0.42, shirt, 0, 1.4, 0, person);

    const head = sphere(0.32, skin, 0, 2.15, 0, person);
    const hair = sphere(0.34, colors.dark, 0, 2.27, -0.05, person);
    hair.scale.y = 0.65;

    const legs = [];
    const arms = [];
    [-1, 1].forEach(side => {
      const leg = new THREE.Group();
      leg.position.set(side * 0.18, 1, 0);
      box(0.24, 0.75, 0.25, "#667263", 0, -0.37, 0, leg);
      box(0.26, 0.15, 0.4, colors.white, 0, -0.78, 0.07, leg);
      person.add(leg);
      legs.push(leg);

      const arm = cylinder(0.105, 0.12, 0.65, shirt, side * 0.42, 1.48, 0, person);
      arm.rotation.z = side * 0.16;
      arms.push(arm);
      sphere(0.105, skin, side * 0.48, 1.12, 0, person);
    });

    person.position.set(x, 0.13, z);
    person.scale.setScalar(0.9);
    store.add(person);
    return { person, head, legs, arms };
  }

  function addBasket(person) {
    const basket = new THREE.Group();
    box(0.42, 0.24, 0.32, colors.peach, 0, 0, 0, basket);
    box(0.04, 0.25, 0.04, colors.wood, -0.15, 0.23, 0, basket);
    box(0.04, 0.25, 0.04, colors.wood, 0.15, 0.23, 0, basket);
    box(0.34, 0.04, 0.04, colors.wood, 0, 0.35, 0, basket);
    basket.position.set(-0.58, 0.67, 0.17);
    person.add(basket);
  }

  function ambientShopper(actor, points, speed, phase, carriesBasket = true) {
    if (carriesBasket) addBasket(actor.person);
    const segments = points.map((point, index) => {
      const next = points[(index + 1) % points.length];
      const distance = Math.hypot(next.x - point.x, next.z - point.z);
      return {
        pause: point.pause || 0,
        travel: distance / speed,
        distance
      };
    });
    const cycle = segments.reduce((sum, segment) => sum + segment.pause + segment.travel, 0);

    return time => {
      let remaining = (time + phase) % cycle;
      let currentIndex = 0;
      let progress = 0;
      let walking = false;

      for (let index = 0; index < segments.length; index++) {
        const segment = segments[index];
        if (remaining < segment.pause) {
          currentIndex = index;
          break;
        }
        remaining -= segment.pause;
        if (remaining < segment.travel) {
          currentIndex = index;
          progress = segment.travel ? remaining / segment.travel : 1;
          walking = true;
          break;
        }
        remaining -= segment.travel;
        currentIndex = (index + 1) % points.length;
      }

      const current = points[currentIndex];
      const next = points[(currentIndex + 1) % points.length];
      const eased = THREE.MathUtils.smoothstep(progress, 0, 1);
      const x = THREE.MathUtils.lerp(current.x, next.x, eased);
      const z = THREE.MathUtils.lerp(current.z, next.z, eased);
      const dx = next.x - current.x;
      const dz = next.z - current.z;
      const heading = Math.atan2(dx, dz);

      actor.person.position.x = x;
      actor.person.position.z = z;
      actor.person.rotation.y = THREE.MathUtils.damp(
        actor.person.rotation.y,
        heading,
        4,
        frameDelta
      );

      const stride = walking ? Math.sin(time * speed * 5 + phase) * 0.36 : 0;
      actor.legs[0].rotation.x = stride;
      actor.legs[1].rotation.x = -stride;

      const browsing = !walking && current.action === "browse";
      const scanning = !walking && current.action === "scan";
      actor.arms[0].rotation.z = browsing
        ? -0.62 + Math.sin(time * 1.7 + phase) * 0.1
        : scanning ? -0.45 : -0.12;
      actor.arms[1].rotation.z = scanning
        ? 0.55 + Math.sin(time * 1.8 + phase) * 0.08
        : 0.12;
      actor.head.rotation.y = browsing || scanning
        ? Math.sin(time * 0.65 + phase) * 0.12
        : 0;
    };
  }

  const shoppers = [
    ambientShopper(
      character(-8.5, -3.3, colors.peach),
      [
        { x: -8.5, z: -3.3, pause: 3.2, action: "browse" },
        { x: -8.5, z: -1.3, pause: 0.5 },
        { x: -6.6, z: -1.3, pause: 1.2, action: "browse" },
        { x: -6.6, z: -3.2, pause: 0.6 },
        { x: -8.5, z: -3.3, pause: 1.4, action: "browse" }
      ],
      0.8, 0.7
    ),
    ambientShopper(
      character(-1.3, -3.2, colors.sage),
      [
        { x: -1.3, z: -3.2, pause: 2.8, action: "browse" },
        { x: -2.4, z: -1.3, pause: 0.4 },
        { x: -1.5, z: 0.2, pause: 1 },
        { x: 1, z: 0.2, pause: 0.6 },
        { x: 1.2, z: -1.2, pause: 0.5 },
        { x: 0.8, z: -3.2, pause: 1.8, action: "browse" }
      ],
      0.95, 4.1
    ),
    ambientShopper(
      character(8.5, -3.1, colors.cream),
      [
        { x: 8.5, z: -3.1, pause: 2.4, action: "browse" },
        { x: 9, z: -1.2, pause: 0.6 },
        { x: 11.3, z: 0.8, pause: 0.6 },
        { x: 11.3, z: 2.4, pause: 1.7, action: "browse" },
        { x: 11.3, z: 4.5, pause: 0.4 },
        { x: 10.1, z: 5.4, pause: 1.4 }
      ],
      0.85, 8.3
    ),
    ambientShopper(
      character(3.8, 0.4, colors.olive),
      [
        { x: 3.8, z: 0.4, pause: 0.6 },
        { x: 3.8, z: 2, pause: 0.4 },
        { x: 3.8, z: 5.4, pause: 0.6 },
        { x: 1.8, z: 5.7, pause: 0.5 },
        { x: -2.6, z: 5.7, pause: 3.2, action: "scan" },
        { x: -2.6, z: 6.6, pause: 0.4 },
        { x: 3.8, z: 6.6, pause: 0.4 },
        { x: 3.8, z: 0.4, pause: 0.5 }
      ],
      1.05, 2.4
    )
  ];

  // A subtle camera drift keeps the full store in view.
  gsap.to(camera.position, {
    x: 21.1,
    y: 18.5,
    z: 24.3,
    duration: 15,
    ease: "sine.inOut",
    repeat: -1,
    yoyo: true
  });
  gsap.to(target, {
    x: 0.45,
    y: 1.35,
    z: -0.2,
    duration: 18,
    ease: "sine.inOut",
    repeat: -1,
    yoyo: true
  });

  // ANIMATION

  const clock = new THREE.Timer();
  let worldActive = true;
  let frameDelta = 0;
  let frameId = null;

  function animate() {
    frameId = null;
    if (!worldActive) return;

    clock.update();
    const time = clock.getElapsed();
    frameDelta = Math.min(clock.getDelta(), 0.05);

    scanProduct.rotation.y = time * 0.22;
    beam.position.y = 1.8 + (Math.sin(time * 1.5) + 1) * 0.42;
    glowMaterial.emissiveIntensity = 1.7 + Math.sin(time * 1.5) * 0.35;
    shoppers.forEach(update => update(time));

    camera.lookAt(target);
    renderer.render(scene, camera);
    frameId = requestAnimationFrame(animate);
  }

  function scheduleFrame() {
    if (frameId === null && worldActive) {
      frameId = requestAnimationFrame(animate);
    }
  }

  scheduleFrame();

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  return {
    setActive(active) {
      if (worldActive === active) return;
      worldActive = active;
      if (worldActive) {
        clock.reset();
        scheduleFrame();
      }
    }
  };
}
