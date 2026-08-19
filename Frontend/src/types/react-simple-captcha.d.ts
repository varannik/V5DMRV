declare module "react-simple-captcha" {
  export function loadCaptchaEnginge(length: number): void;
  export function LoadCanvasTemplate(): JSX.Element;
  export function LoadCanvasTemplateNoReload(): JSX.Element;
  export function validateCaptcha(userInput: string): boolean;
}
