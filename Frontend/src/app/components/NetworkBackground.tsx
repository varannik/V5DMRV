"use client";

import { useEffect, useMemo, useState } from "react";
import Particles, { initParticlesEngine } from "@tsparticles/react";
import { type Container, type ISourceOptions } from "@tsparticles/engine";
import { loadSlim } from "@tsparticles/slim";

/** Soft upward drift — atmospheric CO₂ feel, less dense than the old network mesh. */
export const NetworkBackground = () => {
  const [init, setInit] = useState(false);

  useEffect(() => {
    initParticlesEngine(async (engine) => {
      await loadSlim(engine);
    }).then(() => {
      setInit(true);
    });
  }, []);

  const particlesLoaded = async (_container?: Container): Promise<void> => {};

  const options: ISourceOptions = useMemo(
    () => ({
      background: {
        color: {
          value: "transparent",
        },
      },
      fpsLimit: 60,
      interactivity: {
        events: {
          onClick: {
            enable: false,
          },
          onHover: {
            enable: true,
            mode: "bubble",
          },
        },
        modes: {
          bubble: {
            distance: 140,
            duration: 1.4,
            opacity: 0.55,
            size: 7,
          },
        },
      },
      particles: {
        color: {
          value: ["#f97316", "#fb923c", "#fdba74", "#ea580c"],
        },
        links: {
          enable: false,
        },
        move: {
          direction: "top",
          enable: true,
          outModes: {
            default: "out",
          },
          random: true,
          speed: { min: 0.25, max: 0.85 },
          straight: false,
          drift: 0.15,
          attract: {
            enable: false,
          },
        },
        number: {
          density: {
            enable: true,
            width: 1400,
            height: 1400,
          },
          value: 42,
        },
        opacity: {
          value: { min: 0.12, max: 0.42 },
          animation: {
            enable: true,
            speed: 0.6,
            sync: false,
            startValue: "random",
          },
        },
        shape: {
          type: "circle",
        },
        size: {
          value: { min: 1.5, max: 4.5 },
          animation: {
            enable: true,
            speed: 1.2,
            sync: false,
            startValue: "random",
          },
        },
      },
      detectRetina: true,
      fullScreen: {
        enable: true,
        zIndex: 0,
      },
    }),
    [],
  );

  if (init) {
    return (
      <Particles
        id="tsparticles"
        particlesLoaded={particlesLoaded}
        options={options}
      />
    );
  }

  return null;
};
