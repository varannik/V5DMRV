import userService from "../service/userService.js";

class UserController {
  async register(req, res) {
    try {
      const result = await userService.registerUser(req.body);
      res.status(201).json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async confirm(req, res) {
    try {
      const { email, code } = req.body;
      
      if (!email || !code) {
        return res.status(400).json({ 
          error: "Email and verification code are required" 
        });
      }
      
      const result = await userService.confirmUser(email, code);
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async resendCode(req, res) {
    try {
      const { email } = req.body;
      
      if (!email) {
        return res.status(400).json({ 
          error: "Email is required" 
        });
      }
      
      const result = await userService.resendCode(email);
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async login(req, res) {
    try {
      const { email, password } = req.body;
      
      if (!email || !password) {
        return res.status(400).json({ 
          error: "Email and password are required" 
        });
      }

      // Try Cognito first, fall back to local bypass if region is down
      try {
        const result = await userService.loginUser(email, password);
        return res.json(result);
      } catch (cognitoError) {
        if (process.env.NODE_ENV === 'production') {
          return res.status(401).json({ error: cognitoError.message });
        }
        console.warn(`⚠️ Cognito login failed (${cognitoError.message}), using local bypass`);
        const bypassResult = await userService.localBypassLogin(email, password);
        return res.json(bypassResult);
      }
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async refreshToken(req, res) {
    try {
      const { refreshToken, email } = req.body;
      if (!refreshToken) {
        return res.status(400).json({ error: "Refresh token is required" });
      }
      const result = await userService.refreshToken(refreshToken, email);
      res.json(result);
    } catch (error) {
      const status = error.message?.includes("expired") || error.message?.includes("revoked") ? 401 : 400;
      res.status(status).json({ error: error.message });
    }
  }

  async listUsers(req, res) {
    try {
      const users = await userService.listUsers();
      res.json(users);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  async updateUser(req, res) {
    const username = req.params.username;
    const updates = req.body;

    try {
      const result = await userService.updateUser(username, updates);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  }

  async logout(req, res) {
    try {
      const authHeader = req.headers.authorization;
      
      if (!authHeader) {
        return res.status(401).json({ 
          error: "Authorization header missing" 
        });
      }

      const accessToken = authHeader.split(" ")[1];
      
      if (!accessToken) {
        return res.status(401).json({ 
          error: "Access token missing" 
        });
      }
      
      const result = await userService.logoutUser(accessToken);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  }

  async forgotPassword(req, res) {
    try {
      const { email } = req.body;
      
      if (!email) {
        return res.status(400).json({ 
          error: "Email is required" 
        });
      }
      
      const result = await userService.forgotPassword(email);
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async confirmForgotPassword(req, res) {
    try {
      const { email, code, newPassword } = req.body;
      
      if (!email || !code || !newPassword) {
        return res.status(400).json({ 
          error: "Email, verification code, and new password are required" 
        });
      }
      
      const result = await userService.confirmForgotPassword(email, code, newPassword);
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }
}

export default new UserController();