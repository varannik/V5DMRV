import * as React from "react";
import { motion } from "framer-motion";
import styles from "./LoginAnim.module.css";

const LoginAnimation: React.FC = () => {
  return (
    <div className={styles.loginAnimation}>
      
      {/* Professional Carbon Capture Technology Visualization */}
      <motion.div 
        className={styles.carbonTech}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 1.2, ease: "easeOut" }}
      >
        <svg viewBox="0 0 500 500" className={styles.techVisual}>
          <defs>
            {/* Professional Gradients */}
            <linearGradient id="techGradient1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" style={{ stopColor: '#1e3c72', stopOpacity: 1 }} />
              <stop offset="100%" style={{ stopColor: '#2a5298', stopOpacity: 1 }} />
            </linearGradient>
            
            <linearGradient id="techGradient2" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" style={{ stopColor: '#f46d1d', stopOpacity: 1 }} />
              <stop offset="100%" style={{ stopColor: '#ff9800', stopOpacity: 1 }} />
            </linearGradient>

            <linearGradient id="carbonGradient" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" style={{ stopColor: '#37474f', stopOpacity: 0.8 }} />
              <stop offset="100%" style={{ stopColor: '#263238', stopOpacity: 0.9 }} />
            </linearGradient>

            <radialGradient id="glowEffect">
              <stop offset="0%" style={{ stopColor: '#f46d1d', stopOpacity: 0.6 }} />
              <stop offset="50%" style={{ stopColor: '#f46d1d', stopOpacity: 0.3 }} />
              <stop offset="100%" style={{ stopColor: '#f46d1d', stopOpacity: 0 }} />
            </radialGradient>

            <filter id="techGlow">
              <feGaussianBlur stdDeviation="2" result="coloredBlur"/>
              <feMerge>
                <feMergeNode in="coloredBlur"/>
                <feMergeNode in="SourceGraphic"/>
              </feMerge>
            </filter>

            <filter id="dataStream">
              <feGaussianBlur stdDeviation="1.5"/>
              <feComponentTransfer>
                <feFuncA type="discrete" tableValues="0 .5 .5 .5 1"/>
              </feComponentTransfer>
            </filter>
          </defs>

          {/* Carbon Capture Facility Core */}
          <g className={styles.captureCore}>
            {/* Main Processing Unit */}
            <motion.rect
              x="200" y="180" width="100" height="140"
              fill="url(#techGradient1)"
              stroke="#1e3c72"
              strokeWidth="2"
              rx="8"
              filter="url(#techGlow)"
              animate={{ 
                filter: ["url(#techGlow)", "brightness(1.2)", "url(#techGlow)"]
              }}
              transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
            />

            {/* Processing Modules */}
            <rect x="210" y="190" width="80" height="25" fill="#2a5298" opacity="0.7" rx="4"/>
            <rect x="210" y="220" width="80" height="25" fill="#2a5298" opacity="0.7" rx="4"/>
            <rect x="210" y="250" width="80" height="25" fill="#2a5298" opacity="0.7" rx="4"/>
            <rect x="210" y="280" width="80" height="25" fill="#2a5298" opacity="0.7" rx="4"/>

            {/* Status Indicators */}
            <motion.circle
              cx="220" cy="202" r="3"
              fill="#4CAF50"
              animate={{ opacity: [0.3, 1, 0.3] }}
              transition={{ repeat: Infinity, duration: 2 }}
            />
            <motion.circle
              cx="220" cy="232" r="3"
              fill="#4CAF50"
              animate={{ opacity: [0.3, 1, 0.3] }}
              transition={{ repeat: Infinity, duration: 2, delay: 0.5 }}
            />
            <motion.circle
              cx="220" cy="262" r="3"
              fill="#4CAF50"
              animate={{ opacity: [0.3, 1, 0.3] }}
              transition={{ repeat: Infinity, duration: 2, delay: 1 }}
            />
            <motion.circle
              cx="220" cy="292" r="3"
              fill="#4CAF50"
              animate={{ opacity: [0.3, 1, 0.3] }}
              transition={{ repeat: Infinity, duration: 2, delay: 1.5 }}
            />
          </g>

          {/* CO2 Input Stream */}
          <g className={styles.inputStream}>
            <path
              d="M 100 250 Q 150 250 200 250"
              stroke="url(#carbonGradient)"
              strokeWidth="8"
              fill="none"
              strokeLinecap="round"
            />
            
            {/* CO2 Molecules Input */}
            <motion.g
              animate={{ x: [0, 100] }}
              transition={{ repeat: Infinity, duration: 3, ease: "linear" }}
            >
              <circle cx="80" cy="250" r="4" fill="#37474f"/>
              <circle cx="70" cy="245" r="3" fill="#546e7a"/>
              <circle cx="70" cy="255" r="3" fill="#546e7a"/>
            </motion.g>

            <motion.g
              animate={{ x: [0, 100] }}
              transition={{ repeat: Infinity, duration: 3, ease: "linear", delay: 1 }}
            >
              <circle cx="50" cy="250" r="4" fill="#37474f"/>
              <circle cx="40" cy="245" r="3" fill="#546e7a"/>
              <circle cx="40" cy="255" r="3" fill="#546e7a"/>
            </motion.g>

            <text x="120" y="235" fill="#666" fontSize="11" fontWeight="500">CO₂ Input</text>
          </g>

          {/* Carbon Storage Output */}
          <g className={styles.outputStream}>
            <path
              d="M 300 250 Q 350 250 400 250"
              stroke="#4CAF50"
              strokeWidth="6"
              fill="none"
              strokeLinecap="round"
              opacity="0.8"
            />
            
            {/* Captured Carbon */}
            <motion.rect
              x="380" y="240" width="20" height="20"
              fill="#4CAF50"
              rx="4"
              opacity="0"
              animate={{ opacity: [0, 0.8, 0], x: [300, 400] }}
              transition={{ repeat: Infinity, duration: 4, delay: 2 }}
            />

            <text x="320" y="235" fill="#666" fontSize="11" fontWeight="500">Captured</text>
          </g>

          {/* Data Analytics Dashboard */}
          <g className={styles.analyticsPanel}>
            <rect x="150" y="80" width="200" height="80" fill="white" stroke="#e0e0e0" strokeWidth="1" rx="8" opacity="0.95"/>
            
            {/* Title */}
            <text x="250" y="100" fill="#333" fontSize="12" fontWeight="600" textAnchor="middle">
              CARBON CAPTURE METRICS
            </text>

            {/* Metric Bars */}
            <motion.rect
              x="170" y="110" height="6"
              fill="url(#techGradient2)"
              rx="3"
              initial={{ width: 60 }}
              animate={{ width: [20, 60, 40, 60] }}
              transition={{ repeat: Infinity, duration: 4 }}
            />
            <text x="170" y="125" fill="#666" fontSize="9">Efficiency: 87%</text>

            <motion.rect
              x="170" y="130" height="6"
              fill="#4CAF50"
              rx="3"
              initial={{ width: 50 }}
              animate={{ width: [30, 50, 35, 50] }}
              transition={{ repeat: Infinity, duration: 3.5 }}
            />
            <text x="170" y="145" fill="#666" fontSize="9">Capture Rate: 92%</text>

            <motion.rect
              x="270" y="110" height="6"
              fill="#2196F3"
              rx="3"
              initial={{ width: 45 }}
              animate={{ width: [25, 45, 30, 45] }}
              transition={{ repeat: Infinity, duration: 3 }}
            />
            <text x="270" y="125" fill="#666" fontSize="9">Storage: 78%</text>
          </g>

          {/* Technical Grid Pattern */}
          <g className={styles.techGrid} opacity="0.1">
            <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#666" strokeWidth="0.5"/>
            </pattern>
            <rect width="500" height="500" fill="url(#grid)" />
          </g>

          {/* Molecular Structure Visualization */}
          <g className={styles.molecularViz}>
            <motion.g
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 20, ease: "linear" }}
              style={{ transformOrigin: '250px 380px' }}
            >
              {/* Central Carbon */}
              <circle cx="250" cy="380" r="8" fill="#263238" filter="url(#techGlow)"/>
              
              {/* Oxygen Atoms */}
              <circle cx="230" cy="380" r="6" fill="#f44336"/>
              <circle cx="270" cy="380" r="6" fill="#f44336"/>
              
              {/* Bonds */}
              <line x1="238" y1="380" x2="262" y2="380" stroke="#666" strokeWidth="2"/>
            </motion.g>

            <text x="250" y="410" fill="#666" fontSize="10" textAnchor="middle" fontWeight="500">
              CO₂ Molecular Capture
            </text>
          </g>

          {/* Energy Flow Indicators */}
          <g className={styles.energyFlow}>
            <motion.path
              d="M 200 320 Q 250 340 300 320"
              stroke="url(#techGradient2)"
              strokeWidth="2"
              fill="none"
              strokeDasharray="5,5"
              opacity="0.5"
              animate={{ strokeDashoffset: [0, -10] }}
              transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
            />
          </g>

          {/* System Status Ring */}
          <motion.circle
            cx="250" cy="250" r="180"
            fill="none"
            stroke="url(#techGradient2)"
            strokeWidth="1"
            strokeDasharray="10,5"
            opacity="0.2"
            animate={{ rotate: -360 }}
            transition={{ repeat: Infinity, duration: 60, ease: "linear" }}
            style={{ transformOrigin: '250px 250px' }}
          />

          {/* Data Points */}
          <g className={styles.dataPoints}>
            <motion.g
              animate={{ scale: [1, 1.2, 1], opacity: [0.5, 1, 0.5] }}
              transition={{ repeat: Infinity, duration: 3 }}
            >
              <circle cx="150" cy="350" r="4" fill="#f46d1d" filter="url(#techGlow)"/>
              <text x="150" y="370" fill="#666" fontSize="9" textAnchor="middle">Node A</text>
            </motion.g>

            <motion.g
              animate={{ scale: [1, 1.2, 1], opacity: [0.5, 1, 0.5] }}
              transition={{ repeat: Infinity, duration: 3, delay: 1 }}
            >
              <circle cx="350" cy="350" r="4" fill="#f46d1d" filter="url(#techGlow)"/>
              <text x="350" y="370" fill="#666" fontSize="9" textAnchor="middle">Node B</text>
            </motion.g>
          </g>
        </svg>
      </motion.div>

      {/* Bottom floating image */}
      <motion.img
        src="/loginPage/bottomImg.svg"
        alt="bottomImg"
        className={styles.bottomImg}
        animate={{ y: [0, -10, 0] }}
        transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
      />

      {/* Leafs gently floating */}
      <motion.img
        src="/loginPage/leaf1.svg"
        alt="leaf1"
        className={styles.leaf1}
        animate={{ y: [0, -20, 0] }}
        transition={{ repeat: Infinity, duration: 5, ease: "easeInOut" }}
      />
      <motion.img
        src="/loginPage/leaf2.svg"
        alt="leaf2"
        className={styles.leaf2}
        animate={{ y: [0, -15, 0] }}
        transition={{ repeat: Infinity, duration: 7, ease: "easeInOut" }}
      />

      <div className={styles.leafCon}>
        <motion.img
          src="/loginPage/leaf3.svg"
          alt="leaf3"
          className={styles.leaf3}
          animate={{ y: [0, 10, 0], rotate: [0, 5, -5, 0] }}
          transition={{ repeat: Infinity, duration: 6, ease: "easeInOut" }}
        />
        <motion.img
          src="/loginPage/leaf4.svg"
          alt="leaf4"
          className={styles.leaf4}
          animate={{ y: [0, -10, 0] }}
          transition={{ repeat: Infinity, duration: 8, ease: "easeInOut" }}
        />
      </div>

      {/* Clouds drifting left to right */}
      <motion.img
        src="/loginPage/cloud1.svg"
        alt="cloud1"
        className={styles.cloud1}
        animate={{ x: [0, 100, 0] }}
        transition={{ repeat: Infinity, duration: 20, ease: "linear" }}
      />
      <motion.img
        src="/loginPage/cloud2.svg"
        alt="cloud2"
        className={styles.cloud2}
        animate={{ x: [0, -80, 0] }}
        transition={{ repeat: Infinity, duration: 18, ease: "linear" }}
      />
      <motion.img
        src="/loginPage/cloud3.svg"
        alt="cloud3"
        className={styles.cloud3}
        animate={{ x: [0, -100, 0] }}
        transition={{ repeat: Infinity, duration: 25, ease: "linear" }}
      />
      <motion.img
        src="/loginPage/cloud4.svg"
        alt="cloud4"
        className={styles.cloud4}
        animate={{ x: [0, -100, 0] }}
        transition={{ repeat: Infinity, duration: 25, ease: "linear" }}
      />
      <motion.img
        src="/loginPage/cloud5.svg"
        alt="cloud5"
        className={styles.cloud5}
        animate={{ x: [0, 80, 0] }}
        transition={{ repeat: Infinity, duration: 19, ease: "linear" }}
      />
      <motion.img
        src="/loginPage/cloud6.svg"
        alt="cloud6"
        className={styles.cloud6}
        animate={{ x: [0, -100, 0] }}
        transition={{ repeat: Infinity, duration: 26, ease: "linear" }}
      />

      {/* Circles pulsing */}
      <motion.div
        className={styles.circle1}
        animate={{ scale: [1, 1.2, 1] }}
        transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
      />
      <motion.div
        className={styles.circle2}
        animate={{ scale: [1, 1.3, 1] }}
        transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
      />
      <motion.div
        className={styles.circle3}
        animate={{ scale: [1, 1.1, 1] }}
        transition={{ repeat: Infinity, duration: 5, ease: "easeInOut" }}
      />
      <motion.div
        className={styles.circle4}
        animate={{ scale: [1, 1.25, 1] }}
        transition={{ repeat: Infinity, duration: 6, ease: "easeInOut" }}
      />
      <motion.div
        className={styles.circle5}
        animate={{ scale: [1, 1.2, 1] }}
        transition={{ repeat: Infinity, duration: 7, ease: "easeInOut" }}
      />
    </div>
  );
};

export default LoginAnimation;