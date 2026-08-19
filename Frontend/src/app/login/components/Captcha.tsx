import React, {
  useEffect,
  useState,
  forwardRef,
  useImperativeHandle,
} from "react";
import {
  loadCaptchaEnginge,
  LoadCanvasTemplate,
  validateCaptcha,
} from "react-simple-captcha";
import { Input, message } from "antd";
import { ReloadOutlined } from "@ant-design/icons";
import styles from "./Captcha.module.css";

export interface CaptchaBoxRef {
  verifyCaptcha: () => boolean;
  resetCaptcha: () => void;
}

const CaptchaBox = forwardRef<CaptchaBoxRef>((_, ref) => {
  const [userInput, setUserInput] = useState<string>("");
  const [messageApi, contextHolder] = message.useMessage();
  const [verifyCaptcha, setVerifyCaptcha] = useState<boolean>(false);

  useEffect(() => {
    loadCaptchaEnginge(6);
  }, []);

  // expose methods to parent
  useImperativeHandle(
    ref,
    (): CaptchaBoxRef => ({
      verifyCaptcha: () => {
        if (validateCaptcha(userInput)) {
          // messageApi.success("Captcha verified successfully!");
          setVerifyCaptcha(true)
          return true;
        } else {
          messageApi.error("Invalid captcha, try again!");
          setUserInput("");
          setVerifyCaptcha(false)
          return false;
        }
      },
      resetCaptcha: () => {
        loadCaptchaEnginge(6);
        setUserInput("");
      },
    })
  );

  const handleReload = () => {
    loadCaptchaEnginge(6);
    setUserInput("");
  };

  return (
    <div className={styles.captchaContainer}>
      {contextHolder}
      <div className={styles.captchaBox}>
        <LoadCanvasTemplate />
        <ReloadOutlined
          className={styles.reloadIcon}
          onClick={handleReload}
          style={{ fontSize: 20, color: "#2151FF" }}
        />
      </div>

      <Input
        placeholder="Write text from image"
        value={userInput}
        onChange={(e) => setUserInput(e.target.value)}
      />
    </div>
  );
});

CaptchaBox.displayName = "CaptchaBox"; // ✅ important for forwardRef

export default CaptchaBox;
