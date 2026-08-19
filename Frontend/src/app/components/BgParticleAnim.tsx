"use client";

import { useEffect, useMemo, useState } from "react";
import Particles, { initParticlesEngine } from "@tsparticles/react";
import {
  type Container,
  type ISourceOptions,
  MoveDirection,
  OutMode,
} from "@tsparticles/engine";
import { loadSlim } from "@tsparticles/slim";

interface BgParticleAnimProps {
  gradient?: string;       // 👈 gradient background CSS
  particleColor?: string;
  linkColor?: string;
  speed?: number;
  density?: number;
}

const BgParticleAnim: React.FC<BgParticleAnimProps> = ({
  gradient = "linear-gradient(to bottom, #ebdac6, #f0f0f0)", // 👈 default gradient
  particleColor = "#ffffff",
  linkColor = "#ffffff",
  speed = 2,
  density = 300,
}) => {
  const [init, setInit] = useState(false);

  useEffect(() => {
    initParticlesEngine(async (engine) => {
      await loadSlim(engine);
    }).then(() => setInit(true));
  }, []);

  const particlesLoaded = async (): Promise<void> => {
    // console.log("Particles loaded:", container);
  };

  const options: ISourceOptions = useMemo(
    () => ({
      background: {
        color: { value: "transparent" }, // 👈 transparent background
      },
      fpsLimit: 120,
      interactivity: {
        events: {
        //   onClick: { enable: true, mode: "push" },
          onHover: { enable: true, mode: "grab" },
        },
        modes: {
        //   push: { quantity: 4 },
          repulse: { distance: 200, duration: 0.4 },
          grab: {
            distance: 200,
            links: { opacity: 1 },
          },
        },
      },
      particles: {
        color: { value: particleColor },
        links: {
          color: linkColor,
          distance: 150,
          enable: true,
          opacity: 0.8,
          width: 1,
        },
        move: {
          direction: MoveDirection.none,
          enable: true,
          outModes: { default: OutMode.bounce },
          random: false,
          speed: speed,
          straight: false,
        },
        number: {
          density: { enable: true },
          value: density,
        },
        opacity: { value: 1 },
        shape: { type: "circle" },
        size: { value: { min: 1, max: 8 } },
      },
      detectRetina: true,
    }),
    [particleColor, linkColor, speed, density]
  );

  if (!init) return null;

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100vh",
        background: gradient, // 👈 gradient background applied here
        overflow: "hidden",
      }}
    >
      <Particles
        id="tsparticles"
        particlesLoaded={particlesLoaded}
        options={options}
      />
    </div>
  );
};

export default BgParticleAnim;
