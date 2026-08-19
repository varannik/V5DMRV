import express from "express";
import userController from "../controllers/userController.js";

const router = express.Router();

// Registration and verification routes
router.post("/register", userController.register);
router.post("/confirm", userController.confirm);
router.post("/resend-code", userController.resendCode);

// Authentication routes
router.post("/login", userController.login);
router.post("/logout", userController.logout);
router.post("/refresh-token", userController.refreshToken);

// Password reset routes
router.post("/forgot-password", userController.forgotPassword);
router.post("/reset-password", userController.confirmForgotPassword);

// User management routes
router.get("/users", userController.listUsers);
router.put("/users/:username", userController.updateUser);

export default router;