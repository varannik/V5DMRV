"use client";
import * as React from "react";
import styles from "../styles/KeyBennefits.module.css";
import { SpringValue, animated, useSpring } from "@react-spring/web";
import Image from "next/image";

interface IAppProps {
  scrollYProgress: SpringValue<number>;
}

interface DataObj {
  icon: string;
  title: string;
  desc: string;
}

const keyBenefitData: DataObj[] = [
  {
    icon: "/landingPage/KeyBenefitImg1.svg",
    title: "Carbon credit generation",
    desc: "Carbon credit generation backed by robust, verifiable data.",
  },
  {
    icon: "/landingPage/KeyBenefitImg2.svg",
    title: "Effortless compliance",
    desc: "Effortless compliance with due diligence and reporting standards.",
  },
  {
    icon: "/landingPage/KeyBenefitImg3.svg",
    title: "Confidence in permanence",
    desc: "Confidence in permanence, drawing on 44.01’s proven expertise in mineralisation.",
  },
];

// ✅ Separate animated card component
interface BenefitCardProps {
  item: DataObj;
  scrollYProgress: SpringValue<number>;
}

const BenefitCard: React.FC<BenefitCardProps> = ({ item, scrollYProgress }) => {
  const spring = useSpring({
    y: scrollYProgress.to([0.2, 0.5], [100, 0]),
    config: { tension: 120, friction: 30 },
  });

  return (
    <animated.div className={styles.benefitCard} style={spring}>
      <Image
        src={item.icon}
        alt={item.title}
        className={styles.icon}
        width={140}
        height={140}
      />
      <h3>{item.title}</h3>
      <p>{item.desc}</p>
    </animated.div>
  );
};

const KeyBenefits: React.FC<IAppProps> = ({ scrollYProgress }) => {
  return (
    <div className={styles.keyBenefits}>
      <div className={styles.landing_Header}>
        <div className={styles.content}>
          <p>Benefits</p>
          <h2>Key Benefits of Our MinRV Platform</h2>
        </div>
      </div>

      <div className={styles.gridCon}>
        {keyBenefitData.map((item, index) => (
          <BenefitCard
            key={index}
            item={item}
            scrollYProgress={scrollYProgress}
          />
        ))}
      </div>

      <div className={styles.rightObj}></div>
    </div>
  );
};

export default KeyBenefits;
