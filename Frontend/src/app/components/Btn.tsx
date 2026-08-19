import React from "react";
import { Button } from "antd";
import { ButtonProps } from "antd/es/button";
import { ReactNode } from "react";
import styles from "../styles/CustomBtn.module.css";
import clsx from "clsx";

export type CustomButtonType = "primary" | "outlined";

interface CustomButtonProps extends ButtonProps {
  label: string;
  icon?: ReactNode;
  btnType?: CustomButtonType;
}

const CustomBtn: React.FC<CustomButtonProps> = ({
  label,
  icon,
  btnType = "primary",
  className,
  ...rest
}) => {
  return (
    <Button
      {...rest}
      icon={icon}
      className={clsx(styles.base, styles[`${btnType}`], className)}
    >
      {label}
    </Button>
  );
};

export default CustomBtn;
