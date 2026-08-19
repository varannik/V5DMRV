"use client";
import React, { useEffect, useRef } from "react";
import { useSpring, animated } from "@react-spring/web";
import { useScroll } from "@react-spring/web";
import NavBar from "./landingpage/components/NavBar";
import styles from "./landingpage/styles/landingpage.module.css";
import dynamic from 'next/dynamic';

const Banner = dynamic(() => import('./landingpage/components/Banner'), {
  ssr: false,
});
const Introduction = dynamic(() => import('./landingpage/components/Introduction'), {
  ssr: false,
});
const KeyBenefits = dynamic(() => import('./landingpage/components/KeyBenefits'), {
  ssr: false,
});
const LandingCards = dynamic(() => import('./landingpage/components/LandingCards'), {
  ssr: false,
});
const Testimonials = dynamic(() => import('./landingpage/components/Testimonials'), {
  ssr: false,
});
const Footer = dynamic(() => import('./landingpage/components/Footer'), {
  ssr: false,
});


const LandingPage: React.FC = () => {
  // Track body scroll
  const containerRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    container: containerRef as React.MutableRefObject<HTMLElement>,
  });


  // Cloud 1 (from left)
  const [cloud1Spring, api1] = useSpring(() => ({
    from: { x: -200, opacity: 0, y: 0 },
    to: { x: 0, opacity: 1, y: 0 },
    config: { tension: 60, friction: 20 },
  }));

  // Cloud 2 (from right)
  const [cloud2Spring, api2] = useSpring(() => ({
    from: { y: 250, opacity: 0, x: 0 },
    to: { y: 0, opacity: 1, x: 0 },
    config: { tension: 60, friction: 20 },
  }));

  // Cloud 3 (from right)
  const [cloud3Spring, api3] = useSpring(() => ({
    from: { x: 300, opacity: 0, y: 0 },
    to: { x: 0, opacity: 1, y: 0 },
    config: { tension: 60, friction: 20 },
  }));

  // After initial mount animation, take over Y with scroll
  useEffect(() => {
    api1.start({
      y: scrollYProgress.to((v) => v * 300),
    });
    api2.start({
      y: scrollYProgress.to((v) => v * 350),
    });
    api3.start({
      y: scrollYProgress.to((v) => v * 450),
    });
  }, [scrollYProgress, api1, api2, api3]);

  return (
    <div ref={containerRef} className={styles.LandingLayout}>
      <NavBar />
      <Banner scrollYProgress={scrollYProgress} />
      <Introduction />
      <KeyBenefits scrollYProgress={scrollYProgress} />
      <LandingCards scrollYProgress={scrollYProgress} />
      <Testimonials />
      
      <Footer scrollYProgress={scrollYProgress} />

      {/* Clouds */}
      <animated.img
        src="/cloud.png"
        alt="cloud"
        className={styles.cloud1}
        style={cloud1Spring}
      />
      <animated.img
        src="/cloud.png"
        alt="cloud"
        className={styles.cloud2}
        style={cloud2Spring}
      />
      <animated.img
        src="/cloud.png"
        alt="cloud"
        className={styles.cloud3}
        style={cloud3Spring}
      />

      {/* Decorative objects */}
      <div className={styles.topNavObj}></div>
      <div className={styles.leftObj}></div>
      <div className={styles.rightObj}></div>
    </div>
  );
};

export default LandingPage;