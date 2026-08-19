import * as React from "react";
import styles from "../styles/NavBar.module.css";
import { Button } from "antd";
import { FaRegUser } from "react-icons/fa";
import { HiOutlineMenu } from "react-icons/hi"; // burger + close icons
import { IoClose } from "react-icons/io5";
import NextLink from "next/link"; 
import DemoRequestModal from "./DemoRequestModal";

const NavBar: React.FC = () => {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [modalVisible, setModalVisible] = React.useState(false);

  return (
    <div className={styles.NavBarCon}>
      {/* Logo */}
      <div className={styles.lading_logo}>
        <span className={styles.logo_highlight}>MinRV</span>
      </div>

      {/* Desktop Menu */}
      <ul className={`${styles.MenuCon} ${menuOpen ? styles.showMenu : ""}`}>
        <li 
          className={styles.menuItem}
          onClick={() => setModalVisible(true)}
          style={{ cursor: 'pointer' }}
        >
          Request Demo
        </li>
        <li className={styles.menuItem}>Pricing</li>
        <li className={styles.menuBtnItem}>
          <div className={styles.actionCon}>
            <FaRegUser
            className={styles.userIcon}
              style={{
                fontSize: "24px",
                marginInline: "15px",
                color: "#df7626",
              }}
            />
            <div className={styles.btnOuterCon}>
              <Button type="primary" className={styles.btnAction}>
                  <NextLink href="/login">
              Login
            </NextLink>
              </Button>
            </div>
            <div className={styles.btnOuterCon}>
              <Button type="primary" className={styles.btnAction}>
                <NextLink href="/register">Register</NextLink>
                
              </Button>
            </div>
          </div>
        </li>

        {menuOpen && (
          <IoClose
            className={styles.closeIcon}
            style={{ fontSize: "28px" }}
            onClick={() => setMenuOpen(false)}
          />
        )}

        <div className={styles.leftObj}></div>
      </ul>

      {/* Burger Icon */}
      <div className={styles.burger} onClick={() => setMenuOpen(true)}>
        <HiOutlineMenu size={28} />
      </div>

      <DemoRequestModal 
        visible={modalVisible} 
        onClose={() => setModalVisible(false)} 
      />
    </div>
  );
};

export default NavBar;
