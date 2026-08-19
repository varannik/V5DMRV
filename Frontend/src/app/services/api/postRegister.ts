import { POST_REGISTER_URL, VERIFY_OTP_URL, RESEND_OTP_URL } from "@/app/constant/apiConstant";
import apiClient from "../schema";

export const PostRegister = (data: any): Promise<any> => {
  return apiClient<any>(POST_REGISTER_URL, {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export interface VerifyOTPPayload {
  email: string;
  code: string; // ✅ Note: it's "code" not "otp"
}

export const VerifyOTP = (data: VerifyOTPPayload): Promise<any> => {
  return apiClient<any>(VERIFY_OTP_URL, {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export interface ResendOTPPayload {
  email: string;
}

export const ResendOTP = (data: ResendOTPPayload): Promise<any> => {
  return apiClient<any>(RESEND_OTP_URL, {
    method: "POST",
    body: JSON.stringify(data),
  });
};

