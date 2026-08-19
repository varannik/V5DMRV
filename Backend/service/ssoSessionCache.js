// In-memory cache for SSO sessions
// Sessions expire after 8 hours (extended for continuous use)

class SSOSessionCache {
  constructor() {
    this.sessions = new Map();
    this.processedCodes = new Set();
    
    // Cleanup expired sessions every 10 minutes
    setInterval(() => this.cleanup(), 10 * 60 * 1000);
  }

  createSession(sessionId, authData) {
    this.sessions.set(sessionId, {
      data: authData,
      createdAt: Date.now(),
      expiresAt: Date.now() + 8 * 60 * 60 * 1000 // 8 hours
    });
  }

  getSession(sessionId) {
    const session = this.sessions.get(sessionId);
    
    if (!session) {
      return null;
    }
    
    // Check if expired
    if (Date.now() > session.expiresAt) {
      this.sessions.delete(sessionId);
      return null;
    }
    
    // Keep session for reuse (removed one-time delete)
    // Session will auto-expire after 8 hours
    
    return session.data;
  }

  isCodeProcessed(code) {
    return this.processedCodes.has(code);
  }

  markCodeAsProcessed(code) {
    // Keep processed codes for 10 minutes
    this.processedCodes.add(code);
    setTimeout(() => {
      this.processedCodes.delete(code);
    }, 10 * 60 * 1000);
  }

  cleanup() {
    const now = Date.now();
    for (const [sessionId, session] of this.sessions.entries()) {
      if (now > session.expiresAt) {
        this.sessions.delete(sessionId);
      }
    }
  }
}

export default new SSOSessionCache();

