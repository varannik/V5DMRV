export interface AuthType {
  tenantId?: string;
  roles?: string[];
}

export const DATA_VALIDATION_URL: string = "siteData";

// users
export const USERS_URL: string = "users/list";
// export const POST_PROJECT_FORM_URL: string = "projects";
// export const POST_PROJECT_FORM_URL_UPDATE: string = "projects/update";
// export const POST_PROJECT_FORM_URL_DELETE: string = "projects/delete";
export const POST_REGISTER_URL: string = "register";
export const VERIFY_OTP_URL: string = "confirm";
export const RESEND_OTP_URL: string = "resend-code";
export const POST_LOGIN_URL: string = "login";
export const GET_DASHBOARDDATA_URL: string = "monitor";
export const GET_DASHBOARDDATAVALIDATION_URL: string = "data";


