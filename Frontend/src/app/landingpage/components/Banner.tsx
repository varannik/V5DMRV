"use client";

import { Button } from "antd";
import * as React from "react";
import { useSpring, animated, SpringValue } from "@react-spring/web";
import styles from "../../landingpage/styles/Banner.module.css";
import LogoSlider from "@/app/landingpage/components/LogoSlider";
import Lottie from "lottie-react";
import PlayButton from "../../../accets/PlayButton.json";
import CircleGlow from "../../../accets/CircleGlow.json";
import DemoVideoAnim from "./DemoVideoAnim";
import DemoRequestModal from "./DemoRequestModal";

interface BannerProps {
  scrollYProgress: SpringValue<number>;
}

const Banner: React.FC<BannerProps> = ({ scrollYProgress }) => {
  const [modalVisible, setModalVisible] = React.useState(false);
  // Animate heading based on scroll progress
  const headingSpring = useSpring({
    scale: scrollYProgress.to([0, 0.3], [1, 0.8]),
    opacity: scrollYProgress.to([0, 0.3], [1, 0]),
    config: { tension: 120, friction: 30 },
  });

  const textSpring = useSpring({
    scale: scrollYProgress.to([0.1, 0.4], [1, 0.85]),
    opacity: scrollYProgress.to([0.1, 0.4], [1, 0]),
    config: { tension: 120, friction: 30 },
  });

  const buttonSpring = useSpring({
    scale: scrollYProgress.to([0.15, 0.45], [1, 0.85]),
    opacity: scrollYProgress.to([0.15, 0.45], [1, 0]),
    config: { tension: 120, friction: 30 },
  });


  const cloud1Spring = useSpring({
    from: { y: 0 },
    y: scrollYProgress.to((v) => v * 400), // slowest
    config: { tension: 50, friction: 20 },
  });

  const cloud2Spring = useSpring({
    from: { y: 0 },
    y: scrollYProgress.to((v) => v * 400), // medium
    config: { tension: 50, friction: 20 },
  });

  return (
    <div className={styles.Banner}>
      <div className={styles.collaboration_logos}>
        <img src="https://i.ibb.co/qLxdFgSB/logo-png.png" alt="4401 Logo" className={styles.collab_logo_4401} />
        <div className={styles.collab_divider}></div>
        <img src="https://i.ibb.co/zVF7rJjK/Air-Liquide-logo-PNG1.png" alt="Air Liquide Logo" className={styles.collab_logo_airliquide} />
      </div>

      <animated.h1 style={headingSpring} className={styles.banner_heading}>
        4401 & Air Liquide <span>Digital MRV</span> for Permanent CO2 Decarbonization
      </animated.h1>

      <animated.p style={textSpring}>
        Accelerating industrial-scale carbon removal through advanced dMRV technology. 
        A collaborative initiative to track, verify, and scale permanent mineralization 
        and CO2 sequestration for a sustainable future.
      </animated.p>

      <animated.div style={buttonSpring}>
        <Button 
          type="primary" 
          className={styles.mainbutton}
          onClick={() => setModalVisible(true)}
        >
          Request Demo
        </Button>
      </animated.div>

      <DemoRequestModal 
        visible={modalVisible} 
        onClose={() => setModalVisible(false)} 
      />

      <animated.div className={styles.demo_video}>
        <DemoVideoAnim />
        <animated.img
          src="/cloud.png"
          alt="cloud"
          className={styles.video_cloud1}
          style={cloud1Spring}
        />
        <animated.img
          src="/cloud.png"
          alt="cloud"
          className={styles.video_cloud2}
          style={cloud2Spring}
        />

        <div className={styles.lottieAnim}>
          <Lottie
            animationData={CircleGlow}
            loop
            autoplay
            className={styles.lottie}
            style={{ width: 300, height: 300, zIndex: "8" }}
          />
        </div>
        <div className={styles.lottieAnim}>
          <Lottie
            animationData={PlayButton}
            loop
            autoplay
            className={styles.lottie1}
            style={{ width: 200, height: 200 }}
          />
        </div>
      </animated.div>

      <div className={styles.landing_Header}>
        <div className={styles.content}>
          <p>Our Clients</p>
          <h2>Trusted By Over 100+ Clients Over 30+ Country</h2>
        </div>
      </div>

      <LogoSlider />
    </div>
  );
};

export default Banner;
