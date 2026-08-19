"use client";

import { motion, useMotionValue } from "motion/react";
import { useEffect } from "react";

export default function DemoVideoAnim() {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      mouseX.set(e.clientX);
      mouseY.set(e.clientY);
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, [mouseX, mouseY]);

  return (
    <div>
      <motion.img
        src="/videoImg.png"
        alt="Animated"
        // className={styles.videoImg}
        style={{
          width: "100%",
          height: "auto",
          margin: "auto",
          zIndex: "1",
          // rotateX,
          // rotateY,
          // scale,
          transformStyle: "preserve-3d",
          borderRadius: "16px",
        }}
      />
    </div>
  );
}
