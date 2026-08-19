import { useInView, animated } from "@react-spring/web";
import * as React from "react";
import styles from "../styles/Indroduction.module.css";

const Introduction: React.FC = () => {
  // 🔹 Left section (text fade-in)
  const [refLeft, leftSpring] = useInView(() => ({
    from: { opacity: 0, y: 40 },
    to: { opacity: 1, y: 0 },
    config: { tension: 50, friction: 20 },
  }));

  // 🔹 Images fade/slide in
  const [refImg1, imgSpring1] = useInView(() => ({
    from: { opacity: 0, y: 50 },
    to: { opacity: 1, y: 0 },
    config: { tension: 40, friction: 20 },
    delay: 200,
  }));
  const [refImg2, imgSpring2] = useInView(() => ({
    from: { opacity: 0, y: 100 },
    to: { opacity: 1, y: 0 },
    config: { tension: 40, friction: 20 },
    delay: 600,
  }));
  const [refImg3, imgSpring3] = useInView(() => ({
    from: { opacity: 0, y: 150 },
    to: { opacity: 1, y: 0 },
    config: { tension: 40, friction: 20 },
    delay: 700,
  }));

  // 🔹 Clouds animations
  const [refCloud1, cloud1Spring] = useInView(() => ({
    from: { opacity: 0, x: -120 },
    to: { opacity: 1, x: 0 },
    config: { tension: 40, friction: 18 },
  }));

  const [refCloud2, cloud2Spring] = useInView(() => ({
    from: { opacity: 0, x: -120 },
    to: { opacity: 1, x: 0 },
    config: { tension: 40, friction: 18 },
    delay: 200,
  }));

  const [refCloud3, cloud3Spring] = useInView(() => ({
    from: { opacity: 0, x: 180 },
    to: { opacity: 1, x: 0 },
    config: { tension: 40, friction: 18 },
    delay: 400,
  }));

  return (
    <div className={styles.Indroduction}>
      <div className={styles.innerCon}>
        <animated.section
          ref={refLeft}
          style={leftSpring}
          className={styles.intro_leftSideCon}
        >
          <h4>Introduction</h4>
          <h2>Overview of MinRV</h2>
          <p>
            MinRV is 44.01’s end-to-end digital MRV (Measurement, Reporting,
            and Verification) platform, purpose-built to track CO₂ from capture
            through to permanent storage. Designed to set a new standard in
            transparency, MinRV unifies project emissions, monitoring data,
            and reporting requirements into a single platform.
          </p>
        </animated.section>

        <section className={styles.intro_rightSideCon}>
          <animated.img
            ref={refImg1}
            src="/introImg1.png"
            alt="inroImg1"
            style={imgSpring1}
            className={styles.introImg1}
          />
          <animated.img
            src="/introImg2.png"
            alt="introImg2"
            style={imgSpring2}
            ref={refImg2}
            className={styles.introImg2}
          />
          <animated.img
            src="/introImg3.png"
            alt="introImg3"
            style={imgSpring3}
            ref={refImg3}
            className={styles.introImg3}
          />

          <animated.img
            ref={refCloud2}
            src="/cloud.png"
            alt="cloud"
            style={cloud2Spring}
            className={styles.cloud2}
          />
          <animated.img
            ref={refCloud3}
            src="/cloud.png"
            alt="cloud"
            style={cloud3Spring}
            className={styles.cloud3}
          />
        </section>

        <animated.img
          ref={refCloud1}
          src="/cloud.png"
          alt="cloud"
          style={cloud1Spring}
          className={styles.cloud1}
        />
      </div>
    </div>
  );
};

export default Introduction;
