import * as React from "react";
import styles from "../styles/Banner.module.css";
import Marquee from "react-fast-marquee";
import Image from "next/image";
interface Logo {
  id: number;
  name: string;
  image: string;
}

const logos: Logo[] = [
  { id: 1, name: "oracle", image: "/oracle logo.svg" },
  { id: 2, name: "aws", image: "/aws logo.svg" },
  { id: 3, name: "samsung", image: "/samsung logo.svg" },
  { id: 4, name: "google", image: "/google logo.svg" },
  { id: 5, name: "AMD", image: "/amd logo.svg" },
];

const LogoSlider: React.FC = () => {
  return (
    <div className={styles.logoSlider}>
      <Marquee pauseOnHover={true}>
        <div className={styles.logosCon}>
          {[...logos, ...logos, ...logos].map((item, idx) => (
            <Image
              key={`${item.id}-${idx}`}
              src={item.image}
              alt={item.name}
              className={styles.slider_logo}
              height={50}
              width={192}
            />
          ))}
        </div>
      </Marquee>
    </div>
  );
};

export default LogoSlider;
