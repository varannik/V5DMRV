// services/api/auth.ts
import { POST_LOGIN_URL } from "@/app/constant/apiConstant";
import apiClient from "../schema";

// Login API
export const PostLogin = (data: any): Promise<any> => {
  return apiClient<any>(POST_LOGIN_URL, {
    method: "POST",
    body: JSON.stringify(data),
  });
};

// Forgot Password API - Send OTP
export const PostForgotPassword = (data: { email: string }): Promise<any> => {
  return apiClient<any>("forgot-password", {
    method: "POST",
    body: JSON.stringify(data),
  });
};

// Reset Password API - Verify OTP and update password
export const PostResetPassword = (data: { 
  email: string; 
  code: string; 
  newPassword: string; 
}): Promise<any> => {
  return apiClient<any>("reset-password", {
    method: "POST",
    body: JSON.stringify(data),
  });
};