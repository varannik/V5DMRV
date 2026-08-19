"use client";
import * as React from "react";
import styles from "../styles/Footer.module.css";
import { Button } from "antd";
import DemoVideoAnim from "./DemoVideoAnim";
import Lottie from "lottie-react";
import PlayButton from "../../../accets/PlayButton.json";
import CircleGlow from "../../../accets/CircleGlow.json";
import { SpringValue, animated, useInView, useSpring } from "@react-spring/web";
import DemoRequestModal from "./DemoRequestModal";

interface IAppProps {
  scrollYProgress: SpringValue<number>;
}

const Footer: React.FC<IAppProps> = ({ scrollYProgress }) => {
  const [modalVisible, setModalVisible] = React.useState(false);
  // 🔹 Left content animation
  const leftSpring = useSpring({
    opacity: scrollYProgress.to([0.7, 0.9], [0, 1]),
    y: scrollYProgress.to([0.7, 0.9], [100, 0]),
    config: { tension: 120, friction: 30 },
  });

  // 🔹 Right video box animation
  const rightSpring = useSpring({
    opacity: scrollYProgress.to([0.75, 0.95], [0, 1]),
    y: scrollYProgress.to([0.7, 0.9], [100, 0]),
    config: { tension: 120, friction: 25 },
  });

  // Cloud 1: fade + slide from left
  const [refCloud1, cloud1Spring] = useInView(() => ({
    from: { opacity: 0, x: -80 },
    to: { opacity: 1, x: 0 },
    config: { tension: 40, friction: 20 },
    delay: 100,
  }));

  // Cloud 2: fade + slide from right
  const [refCloud2, cloud2Spring] = useInView(() => ({
    from: { opacity: 0, x: 120 },
    to: { opacity: 1, x: 0 },
    config: { tension: 40, friction: 20 },
    delay: 300,
  }));

  // 🔹 Lottie fade-in
  //   const lottieSpring = useSpring({
  //     opacity: scrollYProgress.to([0.8, 1], [0, 1]),
  //     config: { tension: 100, friction: 30 },
  //   });

  return (
    <div className={styles.footerSection}>
      {/* Left Content */}
      <animated.div className={styles.left} style={leftSpring}>
        <h2>
          Get a Demo Session <br /> With One of Our Experts
        </h2>
        <Button 
          type="primary" 
          className={styles.demoButton}
          onClick={() => setModalVisible(true)}
        >
          Request Demo
        </Button>
      </animated.div>

      <DemoRequestModal 
        visible={modalVisible} 
        onClose={() => setModalVisible(false)} 
      />

      {/* Right Content */}
      <animated.div className={styles.right} style={rightSpring}>
        <div className={styles.demo_video}>
          <DemoVideoAnim />

          <animated.img
            ref={refCloud1}
            src="/cloud.png"
            alt="cloud1"
            className={styles.video_cloud1}
            style={cloud1Spring}
          />

          <animated.img
            ref={refCloud2}
            src="/cloud.png"
            alt="cloud2"
            className={styles.video_cloud2}
            style={cloud2Spring}
          />

          {/* Lottie Animations */}
          <animated.div className={styles.lottieAnim}>
            <Lottie
              animationData={CircleGlow}
              loop
              autoplay
              style={{ width: 240, height: 240, zIndex: "8" }}
            />
          </animated.div>
          <animated.div className={styles.lottieAnim}>
            <Lottie
              animationData={PlayButton}
              loop
              autoplay
              style={{ width: 140, height: 140 }}
            />
          </animated.div>
        </div>
      </animated.div>
    </div>
  );
};

export default Footer;
