(() => {
  const assets = new URL('assets/', document.currentScript.src);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const turn = Math.PI * 2;
  let engineReady;

  function loadScript(filename) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL(filename, assets).href;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }

  function initViewer(viewer) {
    const canvas = viewer.querySelector('canvas');
    const isCross = viewer.dataset.model === 'cross';
    const pointerArea = isCross ? viewer.closest('.contact-scene') : viewer;

    function setReady(ready) {
      viewer.classList.toggle('is-live', ready);
      if (ready) viewer.tabIndex = 0;
      else viewer.removeAttribute('tabindex');
    }

    async function start() {
      const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
      if (!context) return;

      const modelFile = isCross ? 'cross-model.js' : 'heart-model.js';
      const modelProperty = isCross ? 'medicalCrossModelData' : 'heartModelData';
      engineReady ??= loadScript('three-heart.min.js');
      await Promise.all([engineReady, loadScript(modelFile)]);
      const {
        AgXToneMapping, DirectionalLight, GLTFLoader, Group, HemisphereLight,
        OrthographicCamera, PMREMGenerator, RoomEnvironment, Scene, WebGLRenderer
      } = window.HeartEngine;
      const data = Uint8Array.from(atob(window[modelProperty]), (character) => character.charCodeAt(0));
      delete window[modelProperty];
      const { scene: model } = await new GLTFLoader().parseAsync(data.buffer, '');

      const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      renderer.toneMapping = AgXToneMapping;
      renderer.toneMappingExposure = 1.13;

      const scene = new Scene();
      const studio = new RoomEnvironment();
      const reflections = new PMREMGenerator(renderer);
      scene.environment = reflections.fromScene(studio, .052, .1, 100, { size: 128 }).texture;
      scene.environmentIntensity = .72;
      studio.dispose();
      reflections.dispose();

      const camera = new OrthographicCamera(-2.5, 2.5, 2.25, -2.25, .1, 40);
      camera.position.set(3.9, -3.1, 10.2);
      camera.lookAt(0, .03, 0);
      const pivot = new Group();
      pivot.add(model);
      scene.add(pivot, new HemisphereLight(0xedf5ff, 0x6481a4, .54));

      function light(color, intensity, position) {
        const lamp = new DirectionalLight(color, intensity);
        lamp.position.set(...position);
        scene.add(lamp);
      }

      light(0xfff5ea, 2.15, [-4.2, 3.8, 6.4]);
      light(0x98bbf4, 1.72, [4.8, 1.9, 1.6]);
      light(0xe5f0ff, 1.25, [.8, 4.8, -3.4]);

      model.traverse((object) => {
        if (!object.isMesh) return;
        object.material.transmission = 0;
        object.material.roughness = Math.max(.27, object.material.roughness);
        object.material.clearcoat = .29;
        object.material.color.multiplyScalar(.92);
      });

      let visible = false;
      let contextLost = false;
      let frame = 0;
      let time = 0;
      let previousYaw = 0;
      let previousPitch = 0;
      let yaw = 0;
      let pitch = 0;
      let hoverX = 0;
      let hoverY = 0;
      let scrollOffset = 0;
      let scrollPitch = 0;
      let readScroll = true;
      let dirtySize = true;
      let drag = null;

      function requestFrame() {
        if (visible && !contextLost && !document.hidden && !frame) {
          time = 0;
          frame = requestAnimationFrame(render);
        }
      }

      function render(now) {
        frame = 0;
        if (!visible || contextLost || document.hidden) return;
        if (dirtySize) {
          dirtySize = false;
          const width = viewer.clientWidth;
          const height = viewer.clientHeight;
          const halfHeight = 2.43;
          const halfWidth = halfHeight * width / height;
          camera.left = -halfWidth;
          camera.right = halfWidth;
          camera.top = halfHeight;
          camera.bottom = -halfHeight;
          camera.updateProjectionMatrix();
          renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
          renderer.setSize(width, height, false);
        }
        if (readScroll) {
          readScroll = false;
          const bounds = viewer.getBoundingClientRect();
          const progress = clamp((innerHeight - bounds.top) / (innerHeight + bounds.height), 0, 1);
          const phase = reduced.matches ? 0 : (isCross ? .47 : .38) - progress;
          scrollOffset = phase * (isCross ? 1.16 : .98);
          scrollPitch = isCross ? phase * .3 : 0;
        }

        const targetYaw = yaw + hoverX + scrollOffset;
        const targetPitch = pitch + hoverY + scrollPitch;
        const seconds = time ? Math.min(.048, (now - time) / 1000) : 1 / 60;
        time = now;
        const ease = reduced.matches || drag ? 1 : 1 - Math.exp(-seconds * 9);
        previousYaw += (targetYaw - previousYaw) * ease;
        previousPitch += (targetPitch - previousPitch) * ease;
        pivot.rotation.set(previousPitch, previousYaw, 0, 'YXZ');
        renderer.render(scene, camera);
        if (!viewer.classList.contains('is-live')) setReady(true);

        const movement = Math.abs(targetYaw - previousYaw) + Math.abs(targetPitch - previousPitch);
        if (movement > .0008) frame = requestAnimationFrame(render);
      }

      function stopDrag(event) {
        if (drag?.id !== event.pointerId) return;
        drag = null;
        viewer.classList.remove('is-dragging');
        requestFrame();
      }

      viewer.addEventListener('pointerdown', (event) => {
        if (!event.isPrimary || event.button !== 0 || contextLost) return;
        const bounds = viewer.getBoundingClientRect();
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch, width: bounds.width };
        hoverX = hoverY = 0;
        viewer.classList.add('is-dragging');
        viewer.setPointerCapture(event.pointerId);
        requestFrame();
      });

      pointerArea.addEventListener('pointermove', (event) => {
        if (drag?.id === event.pointerId) {
          yaw = drag.yaw + (event.clientX - drag.x) / (drag.width * .78) * turn;
          pitch = clamp(drag.pitch + (event.clientY - drag.y) / drag.width * 2.5, -.65, .65);
        } else if (event.pointerType === 'mouse' && !reduced.matches) {
          const bounds = viewer.getBoundingClientRect();
          hoverX = clamp((event.clientX - bounds.left) / bounds.width - .5, -.5, .5) * (isCross ? .94 : .68);
          hoverY = clamp((event.clientY - bounds.top) / bounds.height - .5, -.5, .5) * (isCross ? .57 : .44);
        } else return;
        requestFrame();
      }, { passive: true });

      pointerArea.addEventListener('pointerleave', () => {
        hoverX = hoverY = 0;
        requestFrame();
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => {
        viewer.addEventListener(name, stopDrag);
      });

      viewer.addEventListener('keydown', (event) => {
        const step = Math.PI / 9;
        switch (event.key) {
          case 'ArrowLeft': yaw -= step; break;
          case 'ArrowRight': yaw += step; break;
          case 'ArrowUp': pitch = clamp(pitch - step, -.65, .65); break;
          case 'ArrowDown': pitch = clamp(pitch + step, -.65, .65); break;
          case 'Home': yaw = pitch = 0; break;
          default: return;
        }
        event.preventDefault();
        hoverX = hoverY = 0;
        requestFrame();
      });

      window.addEventListener('scroll', () => {
        if (!visible || reduced.matches) return;
        readScroll = true;
        requestFrame();
      }, { passive: true });
      reduced.addEventListener('change', () => {
        hoverX = hoverY = 0;
        readScroll = true;
        requestFrame();
      });
      document.addEventListener('visibilitychange', requestFrame);
      new ResizeObserver(() => {
        dirtySize = readScroll = true;
        requestFrame();
      }).observe(viewer);
      new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        readScroll = true;
        requestFrame();
      }).observe(viewer);
      canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        contextLost = true;
        setReady(false);
      });
      canvas.addEventListener('webglcontextrestored', () => {
        contextLost = false;
        dirtySize = true;
        requestFrame();
      });

    }

    const preload = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      preload.disconnect();
      start().catch((error) => {
        setReady(false);
        console.warn('Интерактивная модель недоступна', viewer.getAttribute('aria-label'), error);
      });
    }, { rootMargin: '480px 0px' });
    preload.observe(viewer);
  }

  document.querySelectorAll('.hero-viewer').forEach(initViewer);
})();
