import React from "react";
import styles from "../styles/StepProgress.module.css";
import { IoCheckmarkCircle } from "react-icons/io5";
import { motion } from "framer-motion";
import { useAppContext } from "@/context/AppContext";
import { message } from "antd";

interface StepProgressProps {
  steps: string[];
  currentStep: number;
  setCurrent: React.Dispatch<React.SetStateAction<number>>;
}

const StepProgress: React.FC<StepProgressProps> = ({
  steps,
  currentStep,
  setCurrent,
}) => {
  const [messageApi, contextHolder] = message.useMessage();

  const { setNavigateFrom, errorReport } = useAppContext();
  const isIso = typeof window !== 'undefined' && localStorage.getItem('selectedRegistry')?.toLowerCase() === 'isometric';

  const handleOnClick = (index: number) => {
    if (index > currentStep + 1) {
      messageApi.warning({
        content: "Please complete the current step before skipping ahead.",
        duration: 3,
      });
      return;
    }

    if (isIso) {
      if (index >= 6 && currentStep < 5) {
        messageApi.warning({
          content: "Please complete Data Quality Review before proceeding.",
          duration: 3,
        });
        return;
      }
    } else {
      if (index === 6 && !errorReport) {
        messageApi.warning({
          content: "Please run validation before proceeding to Data Monitoring.",
          duration: 3,
        });
        return;
      }
    }

    setNavigateFrom("continue");
    setCurrent(index);
  };

  return (
    <div className={styles.container}>
      {contextHolder}
      <div className={styles.innerCon}>
        {steps.map((step, index) => {
          return (
            <div
              key={index}
              className={styles.stepWrapper}
              onClick={() => handleOnClick(index)}
            >
              {index < currentStep ? (
                <div className={styles.finishCon}>
                  <IoCheckmarkCircle className={styles.finishIcon} />
                  <span
                    className={`${styles.label} ${
                      index === currentStep ? styles.labelActive : ""
                    }`}
                  >
                    {step}
                  </span>
                </div>
              ) : index === currentStep ? (
                <div className={`${styles.circle} ${styles.active}`}>
                  <span
                    className={`${styles.label} ${
                      index === currentStep ? styles.labelActive : ""
                    }`}
                  >
                    {step}
                  </span>
                </div>
              ) : (
                <div className={styles.waitingcircle}>
                  <span className={styles.label}>{step}</span>
                </div>
              )}

              {index < steps.length - 1 && (
                <div className={styles.lineCon}>
                  <div className={styles.line}></div>
                  <motion.div
                    className={styles.finishLine}
                    initial={{ width: "0%" }}
                    animate={{ width: index < currentStep ? "100%" : "0%" }}
                    transition={{ duration: 0.5, ease: "easeInOut" }}
                  ></motion.div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <span className={styles.currentlabel}>{steps[currentStep]}</span>
    </div>
  );
};

export default StepProgress;
