import crypto from "crypto";

export function generateSecretHash(username) {
  const secret = process.env.COGNITO_CLIENT_SECRET;
  if (!secret) return undefined;
  return crypto
    .createHmac("SHA256", secret)
    .update(username + process.env.COGNITO_CLIENT_ID)
    .digest("base64");
}

/** Cognito API params use SecretHash (SignUp, ConfirmSignUp, etc.) */
export function withSecretHash(params, username) {
  const hash = generateSecretHash(username);
  return hash ? { ...params, SecretHash: hash } : params;
}

/** InitiateAuth AuthParameters use SECRET_HASH */
export function withAuthSecretHash(authParameters, username) {
  const hash = generateSecretHash(username);
  return hash ? { ...authParameters, SECRET_HASH: hash } : authParameters;
}
