import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// ==========================================
// 🛡️ NUCLEAR BUNKER MODE - FRONTEND FIREWALL
// ==========================================

// In-memory rate limiting (resets on server restart)
const ipRequestCounts = new Map<string, { count: number; firstRequest: number }>();
const RATE_LIMIT_WINDOW = 60000; // 1 minute
const RATE_LIMIT_MAX = 1000; // 1000 requests per minute per IP (SPAs make many calls)

// Known attacker IPs and malicious ranges
const blockedIPs = new Set([
  '176.117.107.158',
  '45.155.205.', '185.220.101.', '89.248.167.', '89.248.165.',
  '80.82.77.', '185.156.73.', '194.169.175.', '45.135.232.',
  '45.143.200.', '193.32.162.', '141.98.10.', '193.163.125.',
  '45.148.10.', '185.220.100.', '193.27.228.', '89.187.162.',
]);

// Expanded blocked paths (100+ attack vectors)
const blockedPaths = [
  // WordPress
  '/wp-admin', '/wp-login', '/wp-content', '/wp-includes', '/xmlrpc.php',
  // PHPMyAdmin
  '/phpmyadmin', '/pma', '/mysql', '/myadmin', '/mysqladmin', '/dbadmin',
  // Config files
  '/.env', '/.git', '/.svn', '/.htaccess', '/.htpasswd', '/.DS_Store',
  '/config.php', '/configuration.php', '/settings.php', '/wp-config.php',
  '/config.yml', '/config.json', '/database.yml', '/secrets.yml',
  // Admin panels
  '/admin', '/administrator', '/manager', '/console', '/dashboard/admin',
  // Shell/Command
  '/shell', '/cmd', '/command', '/exec', '/system', '/terminal',
  '/c99.php', '/r57.php', '/shell.php', '/backdoor',
  // System paths
  '/cgi-bin', '/scripts', '/bin', '/usr', '/var', '/opt',
  '/etc/passwd', '/etc/shadow', '/etc/hosts', '/proc/self',
  // Cloud configs
  '/.aws', '/.docker', '/.kube', '/.ssh', '/.npmrc', '/.netrc',
  // API exploits
  '/actuator', '/metrics', '/debug', '/trace', '/heapdump',
  '/api/v1/pods', '/api/console', '/_cat', '/_cluster',
  // Common exploits
  '/solr', '/jenkins', '/struts', '/invoker', '/jmx-console',
  '/manager/html', '/web-console', '/status', '/server-status',
];

// Comprehensive attack patterns (60+ patterns)
const attackPatterns = [
  // Command Injection
  /wget\s+http/i, /curl\s+http/i, /rm\s+-rf/i, /chmod\s+[0-7]{3,4}/i,
  /\/bin\/sh/i, /\/bin\/bash/i, /\/bin\/zsh/i, /\|\s*sh/i, /`.*`/,
  /\$\(.*\)/, /;\s*cat\s/i, /nc\s+-[el]/i, /netcat/i, /base64\s+-d/i,
  // SQL Injection
  /union\s+(all\s+)?select/i, /select\s+.*from\s+/i, /drop\s+(table|database)/i,
  /insert\s+into/i, /delete\s+from/i, /update\s+.*set/i, /;\s*--/,
  /'\s*or\s+'?1/i, /'\s*or\s+'?'?\s*=/i, /information_schema/i,
  // XSS
  /<script[\s>]/i, /<\/script>/i, /javascript\s*:/i, /on(load|error|click)\s*=/i,
  /eval\s*\(/i, /<iframe/i, /<svg.*onload/i, /document\.(cookie|location)/i,
  // Path Traversal
  /\.\.\//g, /\.\.\\/, /%2e%2e/i, /%252e/i, /etc\/passwd/i,
  // SSRF/XXE
  /<!ENTITY/i, /<!DOCTYPE.*SYSTEM/i, /file:\/\//i, /gopher:\/\//i,
  // Log4j
  /\$\{jndi:/i, /\$\{lower:/i, /\$\{env:/i,
  // Template Injection
  /\{\{.*\}\}/i, /\$\{.*\}/i, /<%= ?.*%>/i, /#\{.*\}/i,
];

// Malicious user agents (30+ patterns)
const badAgents = [
  'sqlmap', 'nikto', 'nmap', 'masscan', 'zgrab', 'gobuster', 'dirbuster',
  'wpscan', 'nuclei', 'httpx', 'curl/', 'wget/', 'python-requests',
  'scrapy', 'phantomjs', 'headlesschrome', 'bot', 'crawler', 'spider',
  'scan', 'attack', 'exploit', 'hack', 'inject', 'payload',
  'libwww', 'lwp-', 'java/', 'perl/', 'ruby/', 'go-http', 'axios/',
];

export function middleware(request: NextRequest) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 
             request.headers.get('x-real-ip') || 
             request.headers.get('cf-connecting-ip') ||
             'unknown';
  const path = request.nextUrl.pathname.toLowerCase();
  const userAgent = (request.headers.get('user-agent') || '').toLowerCase();
  
  // ==========================================
  // 🔓 SKIP ALL CHECKS FOR AUTHENTICATED USERS
  // ==========================================
  const authHeader = request.headers.get('authorization');
  const cookies = request.headers.get('cookie') || '';
  const hasAuthToken = authHeader && (authHeader.startsWith('Bearer ') || authHeader.length > 20);
  const hasAuthCookie = cookies.includes('token=') || cookies.includes('session=') || cookies.includes('auth=');
  
  // Authenticated users bypass ALL security checks (SSO users)
  if (hasAuthToken || hasAuthCookie) {
    return NextResponse.next();
  }
  const now = Date.now();

  // ==========================================
  // 🔓 WHITELIST - ALLOW ALL LEGITIMATE PATHS
  // ==========================================
  
  // Allow ALL application routes - only block known attack vectors
  const whitelistedPrefixes = [
    '/login',
    '/register', 
    '/process',
    '/ledger',
    '/v3',
    '/api/',
    '/_next',
    '/favicon',
    '/stakeholder',
    '/carbon',
    '/subscription',
  ];
  
  // Skip security checks for application routes
  for (const allowed of whitelistedPrefixes) {
    if (path.startsWith(allowed)) {
      // Still add security headers
      const response = NextResponse.next();
      response.headers.set('X-Frame-Options', 'DENY');
      response.headers.set('X-Content-Type-Options', 'nosniff');
      return response;
    }
  }
  
  // Also skip for static assets
  if (path.match(/\.(js|css|png|jpg|jpeg|gif|svg|ico|woff|woff2|ttf|eot)$/)) {
    return NextResponse.next();
  }

  // ==========================================
  // 1. RATE LIMITING (DDoS Protection)
  // ==========================================
  const ipData = ipRequestCounts.get(ip);
  if (ipData) {
    if (now - ipData.firstRequest < RATE_LIMIT_WINDOW) {
      ipData.count++;
      if (ipData.count > RATE_LIMIT_MAX) {
        console.log(`🚫 [FRONTEND] RATE LIMITED: ${ip} (${ipData.count} requests)`);
        return new NextResponse(JSON.stringify({ error: 'Rate limit exceeded' }), {
          status: 429,
          headers: { 
            'Content-Type': 'application/json',
            'Retry-After': '60',
          },
        });
      }
    } else {
      // Reset window
      ipRequestCounts.set(ip, { count: 1, firstRequest: now });
    }
  } else {
    ipRequestCounts.set(ip, { count: 1, firstRequest: now });
  }

  // Clean up old entries (every 1000 requests)
  if (ipRequestCounts.size > 10000) {
    for (const [key, value] of ipRequestCounts.entries()) {
      if (now - value.firstRequest > RATE_LIMIT_WINDOW) {
        ipRequestCounts.delete(key);
      }
    }
  }

  // ==========================================
  // 2. IP BLOCKLIST
  // ==========================================
  for (const blocked of blockedIPs) {
    if (ip.includes(blocked)) {
      console.log(`🚫 [FRONTEND] BLOCKED IP: ${ip} - ${path}`);
      return new NextResponse(null, { status: 403 });
    }
  }

  // ==========================================
  // 3. PATH BLOCKLIST
  // ==========================================
  for (const blocked of blockedPaths) {
    if (path.includes(blocked)) {
      console.log(`🚫 [FRONTEND] BLOCKED PATH: ${path} from ${ip}`);
      // Return 404 to not reveal we're blocking
      return new NextResponse(null, { status: 404 });
    }
  }

  // ==========================================
  // 4. USER AGENT BLOCKLIST
  // ==========================================
  if (!userAgent || userAgent.length < 10) {
    console.log(`🚫 [FRONTEND] BLOCKED EMPTY UA from ${ip}`);
    return new NextResponse(null, { status: 403 });
  }
  
  for (const bad of badAgents) {
    if (userAgent.includes(bad)) {
      console.log(`🚫 [FRONTEND] BLOCKED UA: ${userAgent.substring(0, 50)} from ${ip}`);
      return new NextResponse(null, { status: 403 });
    }
  }

  // ==========================================
  // 5. ATTACK PATTERN DETECTION
  // ==========================================
  const fullUrl = decodeURIComponent(request.nextUrl.toString());
  for (const pattern of attackPatterns) {
    if (pattern.test(fullUrl)) {
      console.log(`🚨 [FRONTEND] ATTACK BLOCKED from ${ip}: ${pattern}`);
      return new NextResponse(null, { status: 403 });
    }
  }

  // Check request body for POST/PUT requests (via headers since we can't read body in edge)
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    // Check content-length for oversized requests
    const contentLength = parseInt(request.headers.get('content-length') || '0');
    if (contentLength > 10 * 1024 * 1024) { // 10MB limit
      console.log(`🚫 [FRONTEND] OVERSIZED REQUEST: ${contentLength} bytes from ${ip}`);
      return new NextResponse(JSON.stringify({ error: 'Request too large' }), {
        status: 413,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  }

  // ==========================================
  // 6. SECURITY HEADERS
  // ==========================================
  const response = NextResponse.next();
  
  // Maximum security headers
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-XSS-Protection', '1; mode=block');
  response.headers.set('X-DNS-Prefetch-Control', 'off');
  response.headers.set('X-Download-Options', 'noopen');
  response.headers.set('X-Permitted-Cross-Domain-Policies', 'none');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  response.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  
  // Cache control for security
  if (path.startsWith('/api/')) {
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    response.headers.set('Pragma', 'no-cache');
    response.headers.set('Expires', '0');
  }
  
  return response;
}

// Apply to all routes except static files
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.jpg$|.*\\.jpeg$|.*\\.gif$|.*\\.svg$|.*\\.ico$|.*\\.woff$|.*\\.woff2$).*)',
  ],
};

