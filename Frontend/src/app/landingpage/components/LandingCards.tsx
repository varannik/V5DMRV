"use client";

import * as React from "react";
import styles from "../styles/LandingCards.module.css";
import { SpringValue, animated, useSpring, useInView } from "@react-spring/web";

interface IAppProps {
  scrollYProgress: SpringValue<number>;
}

const LandingCards: React.FC<IAppProps> = ({ scrollYProgress }) => {
  // 🔹 Card 1 animation (scroll-based)
  const card1Spring = useSpring({
    opacity: scrollYProgress.to([0.2, 0.4], [0, 1]),
    y: scrollYProgress.to([0.2, 0.4], [50, 0]),
    config: { tension: 120, friction: 30 },
  });

  // 🔹 Card 2 animation (scroll-based)
  const card2Spring = useSpring({
    opacity: scrollYProgress.to([0.5, 0.7], [0, 1]),
    y: scrollYProgress.to([0.5, 0.7], [50, 0]),
    config: { tension: 120, friction: 30 },
  });

  // 🔹 Clouds animate when in view
  const [refCloud1, cloudSpring1] = useInView(() => ({
    from: { opacity: 0, y: 100 },
    to: { opacity: 1, y: 0 },
    config: { tension: 40, friction: 20 },
    delay: 100,
    once: true,
  }));

  const [refCloud2, cloudSpring2] = useInView(() => ({
    from: { opacity: 0, y: 100 },
    to: { opacity: 1, y: 0 },
    config: { tension: 40, friction: 20 },
    delay: 300,
    once: true,
  }));

  // 🔹 Images animate when in view
  const [refImg1, imgSpring1] = useInView(() => ({
    from: { opacity: 0, scale: 0.8, y: 200 },
    to: { opacity: 1, scale: 1, y: 0 },
    config: { tension: 50, friction: 25 },
    delay: 200,
    once: true,
  }));

  const [refImg2, imgSpring2] = useInView(() => ({
    from: { opacity: 0, scale: 0.8, y: 200 },
    to: { opacity: 1, scale: 1, y: 0 },
    config: { tension: 50, friction: 25 },
    delay: 400,
    once: true,
  }));

  return (
    <div className={styles.LandingCards}>
      {/* Card 1 */}
      <section className={styles.container1}>
        <animated.div className={styles.card} style={card1Spring}>
          <div>
            <h3>Our Credibility</h3>
            <p>
              MinRV is rooted in 44.01’s pioneering work as a leader in
              mineralisation. Our unique experience ensures every dataset is
              built on proven methods, and every tonne of CO₂ is accounted for
              permanently.
            </p>
          </div>
          <div className={styles.rightCon}>
            <animated.img
              ref={refImg1}
              src="/landingPage/cardImg1.png"
              alt="cardImg1"
              style={imgSpring1}
            />
          </div>
        </animated.div>
      </section>

      {/* Card 2 */}
      <section className={styles.container2}>
        <animated.div className={styles.card} style={card2Spring}>
          <div className={styles.leftCon}>
            <animated.img
              ref={refImg2}
              src="/landingPage/cardImg2.png"
              alt="cardImg2"
              style={imgSpring2}
            />
          </div>
          <div>
            <h3>Closing Statement</h3>
            <p>
              With MinRV, we are making measurable, verifiable carbon removal
              not just possible, but practical.
            </p>
          </div>
        </animated.div>
      </section>

      {/* Clouds */}
      <animated.img
        ref={refCloud1}
        src="/cloud.png"
        alt="cloud"
        className={styles.cloud1}
        style={cloudSpring1}
      />
      <animated.img
        ref={refCloud2}
        src="/cloud.png"
        alt="cloud"
        className={styles.cloud2}
        style={cloudSpring2}
      />

      <div className={styles.leftObj}></div>
      <div className={styles.rightObj}></div>
    </div>
  );
};

export default LandingCards;
