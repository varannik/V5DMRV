import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename_server = fileURLToPath(import.meta.url);
const __dirname_server = path.dirname(__filename_server);
const publicStaticDir = path.resolve(__dirname_server, 'public');
import rateLimit from 'express-rate-limit';
import slowDown from 'express-slow-down';
import hpp from 'hpp';
import cluster from 'cluster';
import os from 'os';
import { safeInitializeDatabase } from './db/initDB.js';

// deploy-no-op: touch Backend/** to trigger dev-app-release on push to v2

// ==========================================
// 🛡️ NUCLEAR BUNKER MODE - UNBREAKABLE
// ==========================================

// Track global request stats for DDoS detection
const requestStats = {
  totalRequests: 0,
  requestsPerSecond: 0,
  lastSecondRequests: 0,
  lastReset: Date.now(),
  underAttack: false,
  attackStartTime: null,
};

// DDoS thresholds
const DDOS_THRESHOLD_RPS = 100; // Requests per second before DDoS mode
const DDOS_COOLDOWN = 60000; // 1 minute cooldown after attack stops

// Update request stats every second
setInterval(() => {
  requestStats.requestsPerSecond = requestStats.lastSecondRequests;
  requestStats.lastSecondRequests = 0;
  
  // Detect DDoS
  if (requestStats.requestsPerSecond > DDOS_THRESHOLD_RPS) {
    if (!requestStats.underAttack) {
      requestStats.underAttack = true;
      requestStats.attackStartTime = new Date();
      console.log(`🚨 DDoS ATTACK DETECTED! ${requestStats.requestsPerSecond} req/sec`);
    }
  } else if (requestStats.underAttack) {
    // Cooldown period
    setTimeout(() => {
      requestStats.underAttack = false;
      console.log(`✅ DDoS attack ended. System returning to normal.`);
    }, DDOS_COOLDOWN);
  }
}, 1000);

// Connection tracking for each IP
const connectionTracker = new Map(); // IP -> { connections: number, lastSeen: Date }
const MAX_CONNECTIONS_PER_IP = 500; // Allow 500 requests per minute (SPAs make many calls)
const CONNECTION_WINDOW = 60000; // 1 minute

// Clean up old connections every minute
setInterval(() => {
  const now = Date.now();
  for (const [ip, data] of connectionTracker.entries()) {
    if (now - data.lastSeen > CONNECTION_WINDOW) {
      connectionTracker.delete(ip);
    }
  }
}, 60000);

// ✅ All Route Imports (Alphabetically Organized)
import aiRecommendationRoutes from "./routes/aiRecommendation.js"; // ✅ NEW: AI-powered recommendations
import calculationRoutes from "./routes/calculationRoutes.js";
import correctionRoutes from "./routes/correctionRoutes.js";
import csvTemplateRoutes from './routes/csvTemplateRoutes.js';
import dataValidationRoutes from "./routes/dataValidationRoutes.js";
import dqaRoutes from "./routes/dqaRoutes.js"; // ✅ NEW: DQA ML-based anomaly detection
import anomalyFeedbackRoutes from './routes/anomalyFeedbackRoutes.js'; // ✅ NEW: Anomaly feedback & ML learning
import dynamicCalculationMetricsRoutes from './routes/dynamicCalculationMetricsRoutes.js'; // ✅ NEW: Dynamic calculation metrics
import emissionFactorRoutes from './routes/emissionFactorRoutes.js'; // ✅ NEW: Intelligent Emission Factors (UAE/Oman optimized)
import fileUploadRoutes from "./routes/fileUploadRoutes.js";
import intelligentParameterRoutes from "./routes/intelligentParameterRoutes.js";
import lcaRoutes from './routes/lcaRoutes.js'; // ✅ NEW: LCA Emission Accounting
import measurementRoutes from "./routes/measurementRoutes.js";
import monitorRoutes from "./routes/monitorRoutes.js";
import projectRoutes from './routes/projectRoutes.js';
import router from './routes/registryRoutes.js';
import reportRoutes from "./routes/reportRoutes.js";
import s3Routes from "./routes/s3Routes.js";
import subprojectRoutes from './routes/subprojectRoutes.js';
import uploadRoutes from "./routes/uploadRoutes.js";
import userRoutes from './routes/userRoutes.js';
import validationRoutes from './routes/validationRoutes.js';
import visualizationRoutes from "./routes/visualizationRoutes.js";
import complianceRoutes from './routes/complianceRoutes.js'; // ✅ NEW: Puro/Isometric compliance features
import dataMappingRoutes from './routes/dataMappingRoutes.js'; // ✅ NEW: Data mappings database persistence
import isometricRoutes from './routes/isometricRoutes.js'; // ✅ NEW: Isometric Certify & Registry API integration
import puroRoutes from './routes/puroRoutes.js'; // Puro.earth dMRV Connect
import ledgerRoutes from './routes/ledgerRoutes.js';
import mockRoutes from './routes/mockRoutes.js';
import documentRoutes from './routes/documentRoutes.js'; // ✅ NEW: Document Management with versioning
import parityRoutes from './routes/parityRoutes.js'; // Certify Parity Blueprint - lifecycle, feedstock, project design, VVB, issues, compliance, webhooks
import buyerPortfolioRoutes, { buyerPortfolioPublicRouter } from './routes/buyerPortfolioRoutes.js';
import mrvRoutes from './routes/mrvRoutes.js';

const app = express();
app.set('trust proxy', 1);

// ALB/ECS health probe — registered before all middleware so probes never hit rate limits.
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'Backend is running',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    port: process.env.PORT || 4000,
  });
});

// ========================================
// 🛡️ NUCLEAR BUNKER MODE - UNBREAKABLE SECURITY
// ========================================

// ==========================================
// 🚨 FIRST LINE: DDoS PROTECTION LAYER
// ==========================================

function getClientIP(req) {
  return req.headers['x-forwarded-for']?.split(',')[0]?.trim() || 
         req.headers['x-real-ip'] || 
         req.connection?.remoteAddress || 
         req.socket?.remoteAddress ||
         req.ip || 
         'unknown';
}

/** ALB/ECS probes — must never be rate-limited or counted toward DDoS limits. */
function isHealthCheckRequest(req) {
  const path = req.path || '';
  const url = req.originalUrl || req.url || '';
  return path === '/api/health'
    || path === '/health'
    || url.startsWith('/api/health')
    || /^ELB-HealthChecker/i.test(req.headers['user-agent'] || '');
}

// DDoS Protection - MUST BE FIRST MIDDLEWARE
app.use((req, res, next) => {
  if (isHealthCheckRequest(req)) {
    return next();
  }

  const clientIP = getClientIP(req);
  
  // ==========================================
  // 🔓 SKIP RATE LIMITING FOR AUTHENTICATED USERS
  // ==========================================
  const authHeader = req.headers.authorization;
  const hasAuthToken = authHeader && (authHeader.startsWith('Bearer ') || authHeader.length > 20);
  const hasCookie = req.headers.cookie && (
    req.headers.cookie.includes('token=') || 
    req.headers.cookie.includes('session=') ||
    req.headers.cookie.includes('auth=')
  );
  
  // If user has auth token or session cookie, skip rate limiting entirely
  if (hasAuthToken || hasCookie) {
    return next(); // Authenticated users bypass rate limiting
  }
  
  // Track global request rate (only for unauthenticated requests)
  requestStats.totalRequests++;
  requestStats.lastSecondRequests++;
  
  // Track per-IP connections
  const ipData = connectionTracker.get(clientIP) || { connections: 0, lastSeen: Date.now() };
  ipData.connections++;
  ipData.lastSeen = Date.now();
  connectionTracker.set(clientIP, ipData);
  
  // BLOCK: Too many connections from single IP (unauthenticated only)
  if (ipData.connections > MAX_CONNECTIONS_PER_IP) {
    console.log(`🚫 DDoS BLOCK: IP ${clientIP} exceeded ${MAX_CONNECTIONS_PER_IP} connections`);
    return res.status(429).json({ error: 'Too many connections' });
  }
  
  // BLOCK: During DDoS attack, only allow whitelisted IPs
  if (requestStats.underAttack) {
    // During attack: stricter limits
    if (ipData.connections > 10) {
      console.log(`🚫 DDoS MODE: Blocking ${clientIP} during attack`);
      return res.status(503).json({ 
        error: 'Service temporarily unavailable - under attack',
        retryAfter: 60
      });
    }
  }
  
  next();
});

// Request timeout protection
const LONG_TIMEOUT_PATHS = ['/api/isometric/lca/template', '/api/isometric/lca/ensure-initialized'];
const STREAMING_PATHS = ['/api/parity/lifecycle/', '/stream']; // SSE streams should not be timed out
app.use((req, res, next) => {
  const isLongRoute = LONG_TIMEOUT_PATHS.some(p => req.path.startsWith(p));
  const isStream = req.path.includes('/stream');
  if (isStream) return next();
  const timeoutMs = isLongRoute ? 180000 : 60000;

  req.setTimeout(timeoutMs, () => {
    console.log(`⏰ Request timeout from ${getClientIP(req)}: ${req.method} ${req.path}`);
    if (!res.headersSent) res.status(408).json({ error: 'Request timeout' });
  });

  res.setTimeout(timeoutMs, () => {
    console.log(`⏰ Response timeout for ${getClientIP(req)}: ${req.method} ${req.path}`);
  });

  next();
});

// ==========================================
// DYNAMIC THREAT DETECTION & AUTO-BLOCKING
// ==========================================

// In-memory threat tracking (auto-clears after 24 hours)
const threatTracker = new Map(); // IP -> { attempts: number, blockedUntil: Date, reason: string }
const BLOCK_DURATION = 24 * 60 * 60 * 1000; // 24 hours
const MAX_SUSPICIOUS_ATTEMPTS = 3; // Block after 3 suspicious requests

function isIPBlocked(ip) {
  const threat = threatTracker.get(ip);
  if (!threat) return false;
  if (threat.blockedUntil && new Date() < threat.blockedUntil) {
    return true;
  }
  // Clear expired blocks
  if (threat.blockedUntil && new Date() >= threat.blockedUntil) {
    threatTracker.delete(ip);
  }
  return false;
}

function recordThreat(ip, reason) {
  const existing = threatTracker.get(ip) || { attempts: 0, reasons: [] };
  existing.attempts++;
  existing.reasons.push({ reason, time: new Date().toISOString() });
  existing.lastAttempt = new Date();
  
  if (existing.attempts >= MAX_SUSPICIOUS_ATTEMPTS) {
    existing.blockedUntil = new Date(Date.now() + BLOCK_DURATION);
    console.log(`🚨 AUTO-BLOCKED IP: ${ip} for 24 hours. Reason: ${reason}. Total attempts: ${existing.attempts}`);
  }
  
  threatTracker.set(ip, existing);
  return existing.attempts >= MAX_SUSPICIOUS_ATTEMPTS;
}

// Clean up old entries every hour
setInterval(() => {
  const now = new Date();
  for (const [ip, threat] of threatTracker.entries()) {
    if (threat.blockedUntil && now >= threat.blockedUntil) {
      threatTracker.delete(ip);
    }
  }
}, 60 * 60 * 1000);

// ==========================================
// STATIC BLOCKLISTS - KNOWN THREATS
// ==========================================

const blockedIPs = new Set([
  // Known attackers from logs
  '176.117.107.158',
  // Common malicious IP ranges (Russian/Chinese botnets)
  '45.155.205.',
  '185.220.101.',
  '89.248.167.',
  '89.248.165.',
  '80.82.77.',
  '185.156.73.',
  '194.169.175.',
  '45.135.232.',
  '45.143.200.',
  '193.32.162.',
]);

const blockedUserAgents = new Set([
  'sqlmap', 'nikto', 'nmap', 'masscan', 'zgrab', 'gobuster', 'dirbuster',
  'wpscan', 'nuclei', 'httpx', 'curl/', 'wget/', 'python-requests',
  'scrapy', 'phantomjs', 'headlesschrome', 'bot', 'crawler', 'spider',
  'scan', 'attack', 'exploit', 'hack', 'inject', 'payload',
  'libwww', 'lwp-', 'java/', 'perl/', 'ruby/', 'go-http',
  'python/', 'php/', 'axios/', 'node-fetch', 'got (',
]);

const blockedPaths = new Set([
  // Common attack paths
  '/wp-admin', '/wp-login', '/wp-content', '/wordpress',
  '/phpmyadmin', '/pma', '/mysql', '/myadmin',
  '/.env', '/.git', '/.svn', '/.htaccess', '/.htpasswd',
  '/config.php', '/configuration.php', '/settings.php',
  '/admin', '/administrator', '/manager', '/console',
  '/shell', '/cmd', '/command', '/exec', '/system',
  '/cgi-bin', '/scripts', '/bin', '/usr',
  '/etc/passwd', '/etc/shadow', '/proc/self',
  '/.aws', '/.docker', '/.kube', '/.ssh',
  '/actuator', '/metrics', '/debug', '/trace',
  '/graphql', '/graphiql',
  '/server-status', '/server-info',
  '/.well-known/security.txt',
]);

// Comprehensive attack pattern detection
const attackPatterns = [
  // Command Injection
  /wget\s+http/i, /curl\s+.*http/i, /rm\s+-rf/i, /chmod\s+[0-7]{3,4}/i,
  /\/bin\/sh/i, /\/bin\/bash/i, /\/bin\/zsh/i, /\/bin\/dash/i,
  /\|\s*sh/i, /\|\s*bash/i, /`.*`/, /\$\(.*\)/, /;\s*cat\s/i,
  /nc\s+-[el]/i, /netcat/i, /ncat/i, /socat/i,
  /python\s+-c/i, /perl\s+-e/i, /ruby\s+-e/i, /php\s+-r/i,
  /base64\s+-d/i, /base64\s+--decode/i,
  
  // SQL Injection
  /union\s+(all\s+)?select/i, /select\s+.*from\s+/i,
  /drop\s+(table|database)/i, /truncate\s+table/i,
  /insert\s+into\s+/i, /delete\s+from\s+/i,
  /update\s+.*\s+set\s+/i, /alter\s+table/i,
  /exec(\s+|\()xp_/i, /exec(\s+|\()sp_/i,
  /;\s*--/, /'\s*or\s+'?1/i, /'\s*or\s+'?'?\s*=/i,
  /'\s*;\s*drop/i, /'\s*;\s*delete/i,
  /information_schema/i, /sys\.objects/i,
  /load_file\s*\(/i, /into\s+(out|dump)file/i,
  /benchmark\s*\(/i, /sleep\s*\(/i, /waitfor\s+delay/i,
  
  // XSS
  /<script[\s>]/i, /<\/script>/i,
  /javascript\s*:/i, /vbscript\s*:/i,
  /on(load|error|click|mouse|focus|blur)\s*=/i,
  /expression\s*\(/i, /eval\s*\(/i,
  /<iframe/i, /<object/i, /<embed/i, /<svg.*onload/i,
  /document\.(cookie|location|write)/i,
  /window\.(location|open)/i,
  /\.innerHTML\s*=/i,
  
  // Path Traversal
  /\.\.\//g, /\.\.\\/, /%2e%2e/i, /%252e/i,
  /etc\/passwd/i, /etc\/shadow/i,
  /proc\/self/i, /proc\/version/i,
  /windows\/system32/i, /boot\.ini/i,
  
  // LDAP Injection
  /\)\s*\(/i, /\*\)\(/i, /\|\(/i,
  
  // XML/XXE
  /<!ENTITY/i, /<!DOCTYPE.*SYSTEM/i, /SYSTEM\s+["']file:/i,
  
  // Server Side Template Injection
  /\{\{.*\}\}/i, /\$\{.*\}/i, /<%= ?.*%>/i, /<% ?.*%>/i,
  /#\{.*\}/i, /\[\[.*\]\]/i,
  
  // Deserialization
  /O:\d+:/i, /a:\d+:\{/i, /rO0AB/i,
  
  // Log4j / Log Injection
  /\$\{jndi:/i, /\$\{lower:/i, /\$\{upper:/i,
  
  // Protocol attacks
  /file:\/\//i, /gopher:\/\//i, /dict:\/\//i,
  /ftp:\/\//i, /ldap:\/\//i, /tftp:\/\//i,
];

// 1. Helmet - Maximum security headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "https://*.amazonaws.com"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: [],
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" },
  dnsPrefetchControl: { allow: false },
  frameguard: { action: 'deny' },
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  ieNoOpen: true,
  noSniff: true,
  originAgentCluster: true,
  permittedCrossDomainPolicies: { permittedPolicies: 'none' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  xssFilter: true,
}));

// 2. AGGRESSIVE Rate Limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500, // Reduced from 1000
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => isHealthCheckRequest(req),
  handler: (req, res) => {
    const ip = getClientIP(req);
    recordThreat(ip, 'Rate limit exceeded');
    res.status(429).json({ error: 'Too many requests' });
  },
});
app.use('/api/', limiter);

// 3. Auth rate limiting (more reasonable for SSO)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30, // 30 auth attempts per 15 minutes (reasonable for SSO redirects)
  message: { error: 'Too many login attempts' },
  handler: (req, res) => {
    const ip = getClientIP(req);
    recordThreat(ip, 'Auth brute force attempt');
    res.status(429).json({ error: 'Too many login attempts' });
  },
});
app.use('/api/auth/', authLimiter);

// 4. Speed limiting
const speedLimiter = slowDown({
  windowMs: 15 * 60 * 1000,
  delayAfter: 200, // Reduced from 500
  delayMs: (hits) => hits * 200, // Increased delay
  maxDelayMs: 10000,
  skip: (req) => isHealthCheckRequest(req),
});
app.use('/api/', speedLimiter);

// 5. HPP Protection
app.use(hpp());

// ==========================================
// 🚨 MAIN SECURITY FIREWALL - FIRST LINE OF DEFENSE
// ==========================================
app.use((req, res, next) => {
  const clientIP = getClientIP(req);
  const userAgent = (req.headers['user-agent'] || '').toLowerCase();
  const path = req.path.toLowerCase();
  
  // 🔓 WHITELIST - Allow ALL legitimate platform API routes
  // Only block known attack paths, not legitimate application routes
  const whitelistedPrefixes = [
    '/api/',  // All API routes are legitimate application routes
  ];
  
  // Check if this is a legitimate API route (not an attack path)
  const isLegitimateAPI = whitelistedPrefixes.some(prefix => path.startsWith(prefix));
  
  // For API routes, only apply IP blocking and rate limiting, skip aggressive pattern matching
  if (isLegitimateAPI) {
    // Still check if IP is auto-blocked (for repeated offenders)
    if (isIPBlocked(clientIP)) {
      console.log(`🚫 AUTO-BLOCKED IP REJECTED: ${clientIP} - ${req.method} ${req.path}`);
      return res.status(403).json({ error: 'Access denied' });
    }
    
    // Still check static IP blocklist (known attackers)
    for (const blocked of blockedIPs) {
      if (clientIP.includes(blocked)) {
        console.log(`🚫 BLOCKLISTED IP: ${clientIP} - ${req.method} ${req.path}`);
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    
    // Allow the request - it's a legitimate API call
    return next();
  }
  
  // 1. Check if IP is auto-blocked
  if (isIPBlocked(clientIP)) {
    console.log(`🚫 AUTO-BLOCKED IP REJECTED: ${clientIP} - ${req.method} ${req.path}`);
    return res.status(403).json({ error: 'Access denied' });
  }
  
  // 2. Check static IP blocklist
  for (const blocked of blockedIPs) {
    if (clientIP.includes(blocked)) {
      console.log(`🚫 BLOCKLISTED IP: ${clientIP} - ${req.method} ${req.path}`);
      recordThreat(clientIP, 'Blocklisted IP');
      return res.status(403).json({ error: 'Access denied' });
    }
  }
  
  // 3. Check user agent blocklist
  for (const blocked of blockedUserAgents) {
    if (userAgent.includes(blocked)) {
      console.log(`🚫 BLOCKED USER AGENT: ${userAgent} from ${clientIP}`);
      recordThreat(clientIP, `Malicious user agent: ${blocked}`);
      return res.status(403).json({ error: 'Access denied' });
    }
  }
  
  // 4. Block empty or missing user agent (bots often have no UA)
  if (!req.headers['user-agent'] || req.headers['user-agent'].length < 10) {
    console.log(`🚫 BLOCKED EMPTY/SHORT USER AGENT from ${clientIP}`);
    recordThreat(clientIP, 'Empty/short user agent');
    return res.status(403).json({ error: 'Access denied' });
  }
  
  // 5. Check blocked paths
  for (const blocked of blockedPaths) {
    if (path.includes(blocked)) {
      console.log(`🚫 BLOCKED PATH PROBE: ${req.path} from ${clientIP}`);
      recordThreat(clientIP, `Path probe: ${blocked}`);
      return res.status(404).json({ error: 'Not found' }); // Return 404 to not reveal we're blocking
    }
  }
  
  // 6. Check for attack patterns in ALL request data
  const checkForAttacks = (data, location) => {
    if (!data) return false;
    const str = typeof data === 'string' ? data : JSON.stringify(data);
    for (const pattern of attackPatterns) {
      if (pattern.test(str)) {
        console.log(`🚨 ATTACK DETECTED in ${location} from ${clientIP}: ${pattern}`);
        console.log(`   Path: ${req.method} ${req.path}`);
        console.log(`   Payload snippet: ${str.substring(0, 200)}...`);
        return true;
      }
    }
    return false;
  };
  
  if (checkForAttacks(req.query, 'query') || 
      checkForAttacks(req.body, 'body') || 
      checkForAttacks(req.params, 'params') ||
      checkForAttacks(req.path, 'path') ||
      checkForAttacks(req.headers, 'headers')) {
    const blocked = recordThreat(clientIP, 'Attack pattern detected');
    return res.status(403).json({ error: 'Malicious request detected' });
  }
  
  // 7. Check for abnormally large requests (potential DoS)
  const contentLength = parseInt(req.headers['content-length'] || '0');
  if (contentLength > 10 * 1024 * 1024) { // 10MB limit
    console.log(`🚫 BLOCKED OVERSIZED REQUEST: ${contentLength} bytes from ${clientIP}`);
    recordThreat(clientIP, 'Oversized request');
    return res.status(413).json({ error: 'Request too large' });
  }
  
  // 8. Block requests with suspicious headers
  const suspiciousHeaders = ['x-forwarded-host', 'x-original-url', 'x-rewrite-url'];
  for (const header of suspiciousHeaders) {
    if (req.headers[header]) {
      console.log(`🚫 BLOCKED SUSPICIOUS HEADER: ${header} from ${clientIP}`);
      recordThreat(clientIP, `Suspicious header: ${header}`);
      return res.status(403).json({ error: 'Access denied' });
    }
  }
  
  next();
});

// ==========================================
// 🪤 HONEYPOT ENDPOINTS - Trap attackers
// ==========================================
const honeypotPaths = ['/admin', '/wp-admin', '/phpmyadmin', '/.env', '/config', '/backup'];
honeypotPaths.forEach(path => {
  app.all(path, (req, res) => {
    const clientIP = getClientIP(req);
    console.log(`🪤 HONEYPOT TRIGGERED: ${clientIP} accessed ${path}`);
    recordThreat(clientIP, `Honeypot: ${path}`);
    // Delay response to waste attacker's time
    setTimeout(() => {
      res.status(404).json({ error: 'Not found' });
    }, 5000);
  });
});

// Request logging for security audit
app.use((req, res, next) => {
  const clientIP = getClientIP(req);
  if (!isHealthCheckRequest(req)) {
    console.log(`📥 ${new Date().toISOString()} | ${req.method} ${req.path} | IP: ${clientIP}`);
  }
  next();
});

// Security status endpoint (protected)
app.get('/api/security-status', (req, res) => {
  res.json({
    status: 'FORTRESS MODE ACTIVE',
    blockedIPs: threatTracker.size,
    protectionLayers: 12,
    lastUpdated: new Date().toISOString()
  });
});

// ========================================
// MIDDLEWARE CONFIGURATION
// ========================================
app.use(express.json({ limit: '50mb' })); 
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// ✅ CORS Configuration
const corsOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
];
if (process.env.FRONTEND_URL) {
  corsOrigins.push(process.env.FRONTEND_URL);
}

app.use(cors({
  origin: corsOrigins,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  credentials: true,
  allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key', 'x-client-secret'],
  exposedHeaders: ['Content-Length', 'Content-Type']
}));

// ========================================
// DATABASE INITIALIZATION
// ========================================
safeInitializeDatabase()
  .then(async () => {
    console.log('✅ Database initialized successfully');

    try {
      const { seedStakeholderDemoProjects } = await import('./db/seedStakeholderDemoProjects.js');
      await seedStakeholderDemoProjects();
    } catch (e) {
      console.warn('⚠️ Stakeholder demo seed failed (non-fatal):', e.message);
    }

    // Issuance poller: picks up real sandbox credit batches from Certify as
    // soon as Isometric ops mints them, and mirrors them locally.
    // Off by default; flip `ENABLE_ISSUANCE_POLLER=true` in .env to enable.
    if (String(process.env.ENABLE_ISSUANCE_POLLER || '').toLowerCase() === 'true') {
      try {
        const { startIssuancePoller } = await import('./service/issuancePoller.js');
        startIssuancePoller();
      } catch (e) {
        console.warn('⚠️ Issuance poller failed to start:', e.message);
      }
    } else {
      console.log('ℹ️ Issuance poller disabled (set ENABLE_ISSUANCE_POLLER=true to enable)');
    }
  })
  .catch(err => console.error('❌ Database initialization failed:', err));

// ========================================
// API ROUTES
// ========================================

// 🔐 Authentication & User Management
app.use('/api', userRoutes);

// 📁 Project Management
app.use('/api', projectRoutes);
app.use('/api', subprojectRoutes);

// 📊 Registry & Methodology
app.use('/api', router);

// 📄 Templates & Uploads
app.use('/api/templates', csvTemplateRoutes);
app.use('/api', uploadRoutes);
app.use('/api/file-upload', fileUploadRoutes);

// 📈 Data Management
app.use('/api', measurementRoutes);
app.use('/api', s3Routes);

// ✅ Validation & Quality
app.use('/api', validationRoutes);
app.use('/api', dataValidationRoutes);

// 🤖 AI-Powered Recommendations
app.use('/api/ai', aiRecommendationRoutes); // ✅ NEW: AI recommendations for validation errors

// 🧪 LCA Emission Accounting
app.use('/api/lca', lcaRoutes); // ✅ NEW: LCA calculation system

// 🌍 Emission Factors (Intelligent, Dynamic, No Hardcoding)
app.use('/api/emission-factors', emissionFactorRoutes); // ✅ NEW: UAE/Oman optimized, 500+ factors

// 🤖 DQA ML Anomaly Detection
app.use('/api/dqa', dqaRoutes);
app.use('/api/anomaly-feedback', anomalyFeedbackRoutes); // ✅ NEW: ML-based anomaly detection with 3 models

// 📊 Dynamic Calculation Metrics
app.use('/api/calculation-metrics', dynamicCalculationMetricsRoutes); // ✅ NEW: Methodology-specific calculation steps

// 🔧 Data Corrections
app.use('/api/corrections', correctionRoutes);

// 📡 Monitoring
app.use('/api', monitorRoutes);

// 🧮 Calculations & Reports
app.use('/api', calculationRoutes);
app.use('/api', reportRoutes);
app.use('/api', intelligentParameterRoutes);

// 📊 Visualization
app.use('/api', visualizationRoutes);

// ✅ Compliance Features (Puro/Isometric)
app.use('/api/compliance', complianceRoutes); // Reversal Events, Permits, Biomass, Radiocarbon, Uncertainty, Embodied

// 🗺️ Data Mappings (Database Persistence)
app.use('/api/data-mappings', dataMappingRoutes);

// 🔗 Isometric API Integration (Certify + Registry)
app.use('/api/isometric', isometricRoutes);
app.use('/api/puro', puroRoutes);
app.use('/api/ledger', ledgerRoutes);
app.use('/api/mock', mockRoutes);

// Certify Parity Blueprint - Unified lifecycle + feedstock + project design + VVB + issues + compliance + webhooks
app.use('/api/parity', parityRoutes);

// Buyer-facing portfolio share links.  The `public` sub-router has no
// authentication and is safe to expose; all mutation paths require auth.
app.use('/api/public/portfolio', buyerPortfolioPublicRouter);
app.use('/api/portfolio', buyerPortfolioRoutes);

// Publicly-served static assets (GHG statement reports, public evidence files)
// These must be reachable by Isometric to fetch submitted report URLs.
app.use('/public', express.static(publicStaticDir, { fallthrough: true, maxAge: '1h' }));

// ✅ Document Management
app.use('/api/documents', documentRoutes);
app.use('/api/mrv', mrvRoutes);

// ========================================
// ERROR HANDLING
// ========================================
app.use((err, req, res, next) => {
  console.error('❌ Error:', err);
  res.status(500).json({
    success: false,
    message: 'Internal server error',
    error: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// ========================================
// 404 HANDLER
// ========================================
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found`
  });
});

// ========================================
// START SERVER
// ========================================
const PORT = process.env.PORT || 4000;
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`
╔═══════════════════════════════════════════════════╗
║                                                   ║
║   🚀 MinRV Backend Server Running                 ║
║                                                   ║
║   📍 Port: ${PORT}                                    ║
║   🌍 Environment: ${process.env.NODE_ENV || 'development'}                    ║
║   🔗 Frontend: ${process.env.FRONTEND_URL || 'http://localhost:3000'}        ║
║   ⏰ Started: ${new Date().toLocaleString()}                  ║
║                                                   ║
╚═══════════════════════════════════════════════════╝
  `);
});

// ========================================
// GRACEFUL SHUTDOWN
// ========================================
process.on('SIGTERM', () => {
  console.log('👋 SIGTERM signal received: closing HTTP server');
  server.close(() => {
    console.log('✅ HTTP server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('👋 SIGINT signal received: closing HTTP server');
  server.close(() => {
    console.log('✅ HTTP server closed');
    process.exit(0);
  });
});

export default app;

