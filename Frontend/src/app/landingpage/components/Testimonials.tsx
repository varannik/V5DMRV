import * as React from "react";
import styles from "../styles/Testimonials.module.css";
import Marquee from "react-fast-marquee";
import Image from "next/image";

interface Testimonial {
  id: number;
  text: string;
  name: string;
  role: string;
  image: string;
}

export const testimonials: Testimonial[] = [
  {
    id: 1,
    text: "Saturn's attention to detail and creative flair made our collaboration truly enjoyable. The designs they delivered were impressive.",
    name: "Mohammad Asif",
    role: "CEO of Samsung",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 2,
    text: "The professionalism and creativity exceeded our expectations. We look forward to working together again.",
    name: "Sophia Martinez",
    role: "CTO of Oracle",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 3,
    text: "They brought our vision to life with precision and innovation. Truly a world-class experience.",
    name: "James Carter",
    role: "Product Manager at Google",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 4,
    text: "A seamless process from start to finish. Their designs elevated our brand presence.",
    name: "Aisha Khan",
    role: "Marketing Head at AWS",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 5,
    text: "Their dedication and creativity are unmatched. Highly recommended for any business.",
    name: "Liam Johnson",
    role: "CEO of AMD",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 6,
    text: "Fantastic collaboration, timely delivery, and outstanding results. We couldn't be happier.",
    name: "Emily Brown",
    role: "Creative Director at IBM",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 7,
    text: "They understood our requirements perfectly and delivered beyond expectations.",
    name: "David Wilson",
    role: "COO of Intel",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 8,
    text: "An absolute pleasure to work with. The design quality is top-notch.",
    name: "Isabella Rossi",
    role: "Head of UX at Apple",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 9,
    text: "They brought innovation and creativity to every step of the process.",
    name: "Ethan Clark",
    role: "Founder of Tesla Energy",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 10,
    text: "The collaboration was smooth, and the final product was outstanding.",
    name: "Olivia Smith",
    role: "Design Lead at Adobe",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 11,
    text: "Their expertise in design and technology is evident in their work.",
    name: "Daniel Evans",
    role: "Project Lead at Microsoft",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 12,
    text: "Working with them was an absolute delight. They truly understand branding.",
    name: "Sophia Lee",
    role: "CMO of Netflix",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 13,
    text: "They transformed our ideas into something visually stunning.",
    name: "Benjamin Harris",
    role: "CEO of Spotify",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 14,
    text: "From concept to execution, everything was flawless.",
    name: "Ava Thompson",
    role: "Head of Design at Airbnb",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 15,
    text: "Creative, professional, and reliable – exactly what we needed.",
    name: "Noah White",
    role: "CEO of Stripe",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 16,
    text: "The designs resonated perfectly with our audience. Great job!",
    name: "Mia Patel",
    role: "CMO of PayPal",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 17,
    text: "They have a unique ability to blend creativity with strategy.",
    name: "Lucas Garcia",
    role: "VP at LinkedIn",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 18,
    text: "Excellent collaboration, communication, and execution throughout.",
    name: "Charlotte Nguyen",
    role: "CEO of Slack",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 19,
    text: "A team that goes above and beyond to deliver outstanding results.",
    name: "Henry Walker",
    role: "Founder of Dropbox",
    image: "/landingPage/profileImg.png",
  },
  {
    id: 20,
    text: "They captured our vision perfectly and delivered stunning results.",
    name: "Amelia Scott",
    role: "Creative Head at Pinterest",
    image: "/landingPage/profileImg.png",
  },
];

const Testimonials: React.FC = () => {
  return (
    <div className={styles.Testimonials}>
      {/* Header */}
      <div className={styles.landing_Header}>
        <div className={styles.content}>
          <p>Testimonials</p>
          <h2>Here What Our Customers Are Saying About MinRV</h2>
        </div>
      </div>

      {/* Testimonial Cards */}
      <Marquee pauseOnHover={true}>
        <div className={styles.cardsContainer}>
          {testimonials.map((item) => (
            <div key={item.id} className={styles.card}>
              <p className={styles.text}>{item.text}</p>
              <div className={styles.profile}>
                <Image
                  src={item.image}
                  alt={item.name}
                  className={styles.avatar}
                  width={40}
                  height={40}
                />
                <div>
                  <h4>{item.name}</h4>
                  <span>{item.role}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Marquee>
      <Marquee pauseOnHover={true} direction="right">
        <div className={styles.cardsContainer}>
          {testimonials.map((item) => (
            <div key={item.id} className={styles.card}>
              <p className={styles.text}>{item.text}</p>
              <div className={styles.profile}>
                <Image
                  src={item.image}
                  alt={item.name}
                  className={styles.avatar}
                  width={40}
                  height={40}
                />
                <div>
                  <h4>{item.name}</h4>
                  <span>{item.role}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Marquee>

      <div className={styles.centerObj}></div>
    </div>
  );
};

export default Testimonials;
